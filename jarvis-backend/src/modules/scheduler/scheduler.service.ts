import { prisma } from '../../infrastructure/database/prisma';
import { PlannerService } from '../planner/planner.service';
import { NotificationsService } from '../notifications/notifications.service';
import { logger } from '../../infrastructure/logger/logger';

export class SchedulerService {
  private static timer: NodeJS.Timeout | null = null;

  static start(intervalMs = 60_000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.runDueJobs().catch((err) => logger.error('Scheduler tick failed', { error: err?.message }));
    }, intervalMs);
  }

  static stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  static async createJob(
    userId: string,
    input: { name: string; jobType: string; cronExpr?: string; runAt?: string; payload?: unknown }
  ) {
    return prisma.scheduledJob.create({
      data: {
        userId,
        name: input.name,
        jobType: input.jobType,
        cronExpr: input.cronExpr,
        runAt: input.runAt ? new Date(input.runAt) : null,
        nextRunAt: input.runAt ? new Date(input.runAt) : new Date(Date.now() + 60_000),
        payload: input.payload as any,
      },
    });
  }

  static async listJobs(userId: string) {
    return prisma.scheduledJob.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { executions: { orderBy: { startedAt: 'desc' }, take: 5 } },
    });
  }

  static async runDueJobs(): Promise<number> {
    const now = new Date();
    const dueJobs = await prisma.scheduledJob.findMany({
      where: {
        isActive: true,
        nextRunAt: { lte: now },
      },
      take: 20,
    });

    let count = 0;
    for (const job of dueJobs) {
      count++;
      const exec = await prisma.jobExecution.create({
        data: { jobId: job.id, status: 'RUNNING' },
      });

      try {
        let output: unknown = { executed: true };
        if (job.jobType === 'MORNING_BRIEFING') {
          const briefing = await PlannerService.getMorningBriefing(job.userId);
          await NotificationsService.create(job.userId, {
            title: 'Morning Briefing Ready',
            body: briefing.summary,
            category: 'PLANNER',
          });
          output = { summary: briefing.summary };
        } else if (job.jobType === 'EVENING_REVIEW') {
          const review = await PlannerService.getEveningReview(job.userId);
          await NotificationsService.create(job.userId, {
            title: 'Evening Review',
            body: `Completed ${review.completedCount} tasks today. ${review.unfinishedCount} remaining.`,
            category: 'PLANNER',
          });
          output = review;
        }

        await prisma.jobExecution.update({
          where: { id: exec.id },
          data: { status: 'COMPLETED', output: output as any, completedAt: new Date() },
        });

        await prisma.scheduledJob.update({
          where: { id: job.id },
          data: {
            lastRunAt: now,
            isActive: Boolean(job.cronExpr),
            nextRunAt: job.cronExpr ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : null,
          },
        });
      } catch (err: any) {
        await prisma.jobExecution.update({
          where: { id: exec.id },
          data: { status: 'FAILED', error: err?.message ?? 'Job failed', completedAt: new Date() },
        });
      }
    }
    return count;
  }
}
