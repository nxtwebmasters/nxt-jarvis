import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { LeadDeskCalendarEvent, LeadDeskPriority, LeadDeskTask } from '../../integrations/leaddesk/leaddesk.types';
import { isOpen, scoreTask, selectTasks } from '../../integrations/leaddesk/leaddesk.tasks';
import { AppError } from '../../common/errors/app-error';
import { localDateString, safeTimezone, wallClockToDate } from '../../common/timezone';

const FOCUS_PREFIX = '[Focus] ';
const BLOCK_MS = 60 * 60_000;
const STEP_MS = 30 * 60_000;

export interface ScheduleBlock {
  taskId: string;
  title: string;
  priority: LeadDeskPriority;
  startAt: string;
  endAt: string;
}

/** The user's edits to a proposal: blocks left out are dropped, and times may be moved. */
export const approvedBlocksSchema = z
  .array(z.object({ taskId: z.string(), startAt: z.string().datetime(), endAt: z.string().datetime() }))
  .min(1, 'Keep at least one block.')
  .optional();

export class PlannerService {
  private static async getTimezone(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    return safeTimezone(user?.timezone);
  }

  private static eventDate(event: LeadDeskCalendarEvent, timezone: string): string {
    const start = new Date(event.startAt);
    // Imported all-day events are stored as midnight UTC and mean that calendar date everywhere.
    const isDateOnly = event.allDay && start.getTime() % (24 * 60 * 60 * 1000) === 0;
    return localDateString(start, isDateOnly ? 'UTC' : timezone);
  }

  /** LeadDesk's calendar also lists task deadlines and follow-ups; those are not appointments. */
  private static isAppointment(event: LeadDeskCalendarEvent): boolean {
    return event.type !== 'TASK' && event.type !== 'FOLLOW_UP';
  }

  static scoreTask(task: LeadDeskTask, now = new Date()): number {
    return scoreTask(task, now);
  }

  static async listEvents(userId: string, dateStr?: string) {
    const [events, timezone] = await Promise.all([LeadDeskService.listCalendarEvents(userId), this.getTimezone(userId)]);
    const date = dateStr ?? localDateString(new Date(), timezone);
    return {
      date,
      events: events.filter((e) => this.isAppointment(e) && this.eventDate(e, timezone) === date),
    };
  }

  static async getMorningBriefing(userId: string) {
    const [tasks, followUps, events, prefs, timezone] = await Promise.all([
      LeadDeskService.listTasks(userId),
      LeadDeskService.listFollowUps(userId),
      LeadDeskService.listCalendarEvents(userId),
      prisma.userPreference.findUnique({ where: { userId } }),
      this.getTimezone(userId),
    ]);

    const now = new Date();
    const todayStr = localDateString(now, timezone);
    const openTasks = selectTasks(tasks, { filter: 'open' }, timezone, now);
    const overdue = selectTasks(tasks, { filter: 'overdue' }, timezone, now);
    const todaysEvents = events.filter((e) => this.isAppointment(e) && this.eventDate(e, timezone) === todayStr);
    const openFollowUps = followUps.filter((f) => f.status === 'OPEN' || f.status === 'WAITING');
    const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

    return {
      date: todayStr,
      workingHours: {
        start: prefs?.workdayStart ?? '09:00',
        end: prefs?.workdayEnd ?? '18:00',
      },
      summary:
        `You have ${count(openTasks.length, 'open task')} (${overdue.length} overdue), ` +
        `${count(todaysEvents.length, 'calendar event')} today, and ${count(openFollowUps.length, 'open follow-up')}.` +
        (openTasks.length ? ` Your top priority is "${openTasks[0].title}".` : ''),
      topPriorities: openTasks.slice(0, 5),
      overdueTasks: overdue,
      todaysEvents,
      openFollowUps: openFollowUps.slice(0, 5),
    };
  }

  static async proposeDailySchedule(userId: string, dateStr?: string) {
    const [tasks, events, prefs, timezone] = await Promise.all([
      LeadDeskService.listTasks(userId),
      LeadDeskService.listCalendarEvents(userId),
      prisma.userPreference.findUnique({ where: { userId } }),
      this.getTimezone(userId),
    ]);
    const now = new Date();
    const targetDate = dateStr || localDateString(now, timezone);
    const atClock = (hhmm: string) => {
      const [year, month, day] = targetDate.split('-').map(Number);
      const [hour, minute] = hhmm.split(':').map(Number);
      return wallClockToDate({ year, month, day, hour, minute }, timezone).getTime();
    };
    const dayEnd = atClock(prefs?.workdayEnd ?? '18:00');
    // Never plan time that has already passed.
    let cursor = Math.max(atClock(prefs?.workdayStart ?? '09:00'), Math.ceil(now.getTime() / STEP_MS) * STEP_MS);

    const todaysEvents = events.filter((e) => this.isAppointment(e) && this.eventDate(e, timezone) === targetDate);
    const alreadyPlanned = new Set(
      todaysEvents.filter((e) => e.title.startsWith(FOCUS_PREFIX)).map((e) => e.title.slice(FOCUS_PREFIX.length))
    );
    const busy = todaysEvents
      .filter((e) => !e.allDay)
      .map((e) => {
        const start = new Date(e.startAt).getTime();
        return { start, end: e.endAt ? new Date(e.endAt).getTime() : start + BLOCK_MS };
      });
    const queue = tasks
      .filter((t) => isOpen(t) && !alreadyPlanned.has(t.title))
      .sort((a, b) => scoreTask(b, now) - scoreTask(a, now));

    const blocks: ScheduleBlock[] = [];
    for (const task of queue) {
      while (cursor + BLOCK_MS <= dayEnd && busy.some((b) => cursor < b.end && cursor + BLOCK_MS > b.start)) {
        cursor += STEP_MS;
      }
      if (cursor + BLOCK_MS > dayEnd) break;
      blocks.push({
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        startAt: new Date(cursor).toISOString(),
        endAt: new Date(cursor + BLOCK_MS).toISOString(),
      });
      cursor += BLOCK_MS;
    }

    if (!blocks.length) {
      const reason = queue.length
        ? 'There is no free working time left on that day.'
        : 'There are no open tasks left to schedule.';
      return { approvalId: null, date: targetDate, blocks, status: 'EMPTY' as const, reason };
    }

    // Only the latest proposal can be approved, so an old one cannot double-book the day.
    await prisma.approvalRequest.updateMany({
      where: { userId, actionType: 'PLAN_COMMIT', status: 'PENDING' },
      data: { status: 'EXPIRED', resolvedAt: now },
    });
    const approval = await prisma.approvalRequest.create({
      data: {
        userId,
        actionType: 'PLAN_COMMIT',
        description: `Proposed daily schedule for ${targetDate} (${blocks.length} task blocks).`,
        payload: { date: targetDate, blocks } as any,
      },
    });

    return { approvalId: approval.id, date: targetDate, blocks, status: approval.status };
  }

  /** Adds approved blocks to the LeadDesk calendar, skipping any that an earlier attempt already added. */
  static async commitBlocks(
    userId: string,
    approvalId: string,
    payload: { date: string; blocks: ScheduleBlock[]; committed?: string[] },
    edits?: z.infer<typeof approvedBlocksSchema>
  ) {
    const blocks = edits
      ? edits.map((edit) => {
          const original = payload.blocks.find((b) => b.taskId === edit.taskId);
          if (!original) throw new AppError('VALIDATION_ERROR', 'That block is not part of the proposal.', 400);
          if (edit.endAt <= edit.startAt) throw new AppError('VALIDATION_ERROR', 'A block must end after it starts.', 400);
          return { ...original, startAt: edit.startAt, endAt: edit.endAt };
        })
      : payload.blocks;

    const committed = [...(payload.committed ?? [])];
    for (const block of blocks) {
      if (committed.includes(block.taskId)) continue;
      await LeadDeskService.createCalendarEvent(userId, {
        title: `${FOCUS_PREFIX}${block.title}`.slice(0, 180),
        eventType: 'TASK',
        startAt: block.startAt,
        endAt: block.endAt,
        allDay: false,
      });
      committed.push(block.taskId);
      await prisma.approvalRequest.update({
        where: { id: approvalId },
        data: { payload: { ...payload, committed } as any },
      });
    }
    return { date: payload.date, blocks };
  }

  static async getEveningReview(userId: string) {
    const [tasks, timezone] = await Promise.all([
      LeadDeskService.listTasks(userId),
      this.getTimezone(userId),
    ]);
    const now = new Date();
    const todayStr = localDateString(now, timezone);

    const completedToday = tasks.filter(
      (t) =>
        t.status === 'COMPLETED' &&
        t.completedAt &&
        localDateString(new Date(t.completedAt), timezone) === todayStr
    );
    const unfinished = selectTasks(tasks, { filter: 'open' }, timezone, now);
    const overdue = selectTasks(tasks, { filter: 'overdue' }, timezone, now);

    return {
      date: todayStr,
      completedCount: completedToday.length,
      unfinishedCount: unfinished.length,
      overdueCount: overdue.length,
      completedToday,
      carryForwardSuggestions: unfinished.slice(0, 5),
    };
  }

  static async getWeeklyReview(userId: string) {
    return LeadDeskService.getWeeklyReport(userId);
  }
}
