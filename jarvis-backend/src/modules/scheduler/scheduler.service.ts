import { ScheduledJob } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { nextRun } from '../../common/cron';
import { matchTitles } from '../../common/text-match';
import { localDateString } from '../../common/timezone';
import { logger } from '../../infrastructure/logger/logger';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { selectTasks } from '../../integrations/leaddesk/leaddesk.tasks';
import { NotificationsService } from '../notifications/notifications.service';
import { RoutinesService } from '../personal/routines.service';
import { PlannerService } from '../planner/planner.service';
import { UsersService } from '../users/users.service';

const MAX_ATTEMPTS = 3;
const RETRY_MS = 5 * 60_000;

const JOB_NAMES: Record<string, string> = {
  MORNING_BRIEFING: 'Morning briefing',
  EVENING_REVIEW: 'Evening review',
  DEADLINE_MONITOR: 'Deadline check',
  WEEKLY_REPORT: 'Weekly report',
};

export const createJobSchema = z
  .object({
    jobType: z.enum(['MORNING_BRIEFING', 'EVENING_REVIEW', 'DEADLINE_MONITOR', 'WEEKLY_REPORT', 'REMINDER']),
    name: z.string().trim().min(1).max(300).optional(),
    cronExpr: z.string().max(100).optional(),
    runAt: z.string().datetime().optional(),
  })
  .refine((j) => j.cronExpr || j.runAt, 'Choose when it should run.')
  .refine((j) => j.jobType !== 'REMINDER' || j.name, 'Say what the reminder is about.');

export const updateJobSchema = z.object({ isActive: z.boolean().optional(), cronExpr: z.string().max(100).optional() });

export class SchedulerService {
  private static timer: NodeJS.Timeout | null = null;
  private static running = false;

  static start(intervalMs = 15_000): void {
    if (this.timer) return;
    // Work interrupted by a restart is recorded as failed; its job is still due and runs again.
    const interrupted = { status: 'FAILED' as const, error: 'Interrupted by a restart.', completedAt: new Date() };
    Promise.all([
      prisma.jobExecution.updateMany({ where: { status: 'RUNNING' }, data: interrupted }),
      prisma.agentExecution.updateMany({ where: { status: 'RUNNING' }, data: interrupted }),
    ]).catch((err) => logger.error('Could not clean up interrupted work', { error: err?.message }));

    this.timer = setInterval(() => {
      this.runDueJobs().catch((err) => logger.error('Scheduler tick failed', { error: err?.message }));
    }, intervalMs);
  }

  static stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  static async createJob(userId: string, input: z.infer<typeof createJobSchema>) {
    const { timezone } = await UsersService.getSettings(userId);
    const nextRunAt = input.cronExpr ? nextRun(input.cronExpr, timezone) : new Date(input.runAt!);
    if (nextRunAt <= new Date()) throw new AppError('VALIDATION_ERROR', 'That time has already passed.', 400);

    const data = {
      name: input.name ?? JOB_NAMES[input.jobType],
      cronExpr: input.cronExpr ?? null,
      runAt: input.cronExpr ? null : nextRunAt,
      nextRunAt,
      isActive: true,
      payload: {},
    };
    if (input.jobType !== 'REMINDER') {
      // One of each automation per user: saving it again changes its schedule.
      const existing = await prisma.scheduledJob.findFirst({ where: { userId, jobType: input.jobType } });
      if (existing) return prisma.scheduledJob.update({ where: { id: existing.id }, data });
    }
    return prisma.scheduledJob.create({ data: { ...data, userId, jobType: input.jobType } });
  }

  static async listJobs(userId: string) {
    return prisma.scheduledJob.findMany({
      where: { userId, routineId: null },
      orderBy: [{ isActive: 'desc' }, { nextRunAt: 'asc' }],
      include: { executions: { orderBy: { startedAt: 'desc' }, take: 3 } },
      take: 100,
    });
  }

  static async listReminders(userId: string) {
    return prisma.scheduledJob.findMany({
      where: { userId, jobType: 'REMINDER', isActive: true },
      orderBy: { nextRunAt: 'asc' },
      take: 50,
    });
  }

  /** Cancels the one reminder the user described. */
  static async cancelReminder(userId: string, description: string) {
    const reminders = (await this.listReminders(userId)).map((j) => ({ ...j, title: j.name }));
    const matches = matchTitles(reminders, description);
    if (matches.length !== 1) {
      const names = (matches.length ? matches : reminders).slice(0, 8).map((r) => `- ${r.name}`).join('\n');
      throw new AppError(
        'NOT_FOUND',
        reminders.length ? `${matches.length ? 'More than one reminder matches' : 'I could not find a reminder for'} "${description}". Nothing was cancelled. You have:\n\n${names}` : 'You have no reminders to cancel.',
        404
      );
    }
    await prisma.scheduledJob.delete({ where: { id: matches[0].id } });
    return matches[0];
  }

  static async updateJob(userId: string, id: string, input: z.infer<typeof updateJobSchema>) {
    const job = await this.find(userId, id);
    const cronExpr = input.cronExpr ?? job.cronExpr;
    const isActive = input.isActive ?? job.isActive;
    let nextRunAt = job.nextRunAt;
    if (isActive && cronExpr) {
      nextRunAt = nextRun(cronExpr, (await UsersService.getSettings(userId)).timezone);
    } else if (isActive && (!job.runAt || job.runAt <= new Date())) {
      throw new AppError('VALIDATION_ERROR', 'That time has already passed. Create a new reminder instead.', 400);
    }
    return prisma.scheduledJob.update({ where: { id }, data: { cronExpr, isActive, nextRunAt, payload: {} } });
  }

  static async deleteJob(userId: string, id: string) {
    await this.find(userId, id);
    await prisma.scheduledJob.delete({ where: { id } });
    return { deleted: true };
  }

  static async runNow(userId: string, id: string) {
    const job = await this.find(userId, id);
    await this.perform(job);
    return { ran: true };
  }

  /** Recurring jobs keep their local time when the user changes timezone. */
  static async rescheduleAll(userId: string, timezone: string) {
    const jobs = await prisma.scheduledJob.findMany({ where: { userId, isActive: true, cronExpr: { not: null } } });
    for (const job of jobs) {
      await prisma.scheduledJob.update({ where: { id: job.id }, data: { nextRunAt: nextRun(job.cronExpr!, timezone) } });
    }
  }

  static async runDueJobs(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const dueJobs = await prisma.scheduledJob.findMany({
        where: { isActive: true, nextRunAt: { lte: new Date() } },
        orderBy: { nextRunAt: 'asc' },
        take: 20,
      });
      for (const job of dueJobs) await this.runScheduled(job);
      return dueJobs.length;
    } finally {
      this.running = false;
    }
  }

  private static async runScheduled(job: ScheduledJob): Promise<void> {
    const attempt = Number((job.payload as any)?.attempts ?? 0) + 1;
    try {
      await this.perform(job);
    } catch (err: any) {
      if (attempt < MAX_ATTEMPTS) {
        await prisma.scheduledJob.updateMany({
          where: { id: job.id },
          data: { nextRunAt: new Date(Date.now() + RETRY_MS), payload: { attempts: attempt } },
        });
        return;
      }
      await NotificationsService.create(job.userId, {
        title: `${job.name} could not run`,
        body: err?.message ?? 'Unknown error',
        category: 'FAILURE',
      });
    }
    const { timezone } = await UsersService.getSettings(job.userId);
    await prisma.scheduledJob.updateMany({
      where: { id: job.id },
      data: {
        lastRunAt: new Date(),
        isActive: Boolean(job.cronExpr),
        nextRunAt: job.cronExpr ? nextRun(job.cronExpr, timezone) : null,
        payload: {},
      },
    });
  }

  private static async perform(job: ScheduledJob): Promise<void> {
    const exec = await prisma.jobExecution.create({ data: { jobId: job.id, status: 'RUNNING' } });
    try {
      const output = await this.execute(job);
      await prisma.jobExecution.update({
        where: { id: exec.id },
        data: { status: 'COMPLETED', output: output as any, completedAt: new Date() },
      });
    } catch (err: any) {
      await prisma.jobExecution.update({
        where: { id: exec.id },
        data: { status: 'FAILED', error: err?.message ?? 'Job failed', completedAt: new Date() },
      });
      throw err;
    }
  }

  private static async execute(job: ScheduledJob): Promise<unknown> {
    const notify = async (title: string, body: string, category = 'PLANNER') => {
      await NotificationsService.create(job.userId, { title, body, category });
      return { title, body };
    };

    switch (job.jobType) {
      case 'REMINDER':
        return notify('Reminder', job.name, 'REMINDER');
      case 'ROUTINE': {
        const routine = (await RoutinesService.forDate(job.userId)).find((r) => r.id === job.routineId);
        if (!routine || routine.finished) return { skipped: true };
        return notify(routine.name, `Time for your ${routine.name.toLowerCase()}: ${routine.steps.filter((s) => !s.done).map((s) => s.title).join(', ')}.`, 'REMINDER');
      }
      case 'MORNING_BRIEFING':
        return notify('Morning briefing', (await PlannerService.getMorningBriefing(job.userId)).summary);
      case 'EVENING_REVIEW': {
        const review = await PlannerService.getEveningReview(job.userId);
        const next = review.carryForwardSuggestions[0]?.title;
        return notify(
          'Evening review',
          `Completed today: ${review.completedCount}. Still open: ${review.unfinishedCount} (${review.overdueCount} overdue).` +
            (next ? ` First thing tomorrow: "${next}".` : '')
        );
      }
      case 'WEEKLY_REPORT': {
        const report = (await PlannerService.getWeeklyReview(job.userId)) as any;
        const digest = report?.digest ?? report;
        return notify('Weekly report', digest?.markdown ?? 'Your weekly report is ready in LeadDesk.');
      }
      case 'DEADLINE_MONITOR': {
        const [tasks, { timezone }] = await Promise.all([
          LeadDeskService.listTasks(job.userId),
          UsersService.getSettings(job.userId),
        ]);
        const due = selectTasks(tasks, { filter: 'today' }, timezone);
        if (!due.length) return { due: 0, date: localDateString(new Date(), timezone) };
        const names = due.slice(0, 5).map((t) => `"${t.title}"`).join(', ');
        return notify('Deadlines', `${due.length} task${due.length === 1 ? ' is' : 's are'} due today or overdue: ${names}.`, 'DEADLINE');
      }
      default:
        throw new AppError('UNKNOWN_JOB', `Unknown job type ${job.jobType}.`, 400);
    }
  }

  private static async find(userId: string, id: string) {
    const job = await prisma.scheduledJob.findFirst({ where: { id, userId } });
    if (!job) throw new AppError('NOT_FOUND', 'That automation was not found.', 404);
    return job;
  }
}
