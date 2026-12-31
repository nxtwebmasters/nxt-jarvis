import { prisma } from '../../infrastructure/database/prisma';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { LeadDeskPriority, LeadDeskCalendarEvent, LeadDeskTask } from '../../integrations/leaddesk/leaddesk.types';
import { AppError } from '../../common/errors/app-error';
import { localDateString, localHourToDate, safeTimezone } from '../../common/timezone';

const PRIORITY_WEIGHT: Record<LeadDeskPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export interface ScheduleBlock {
  taskId: string;
  title: string;
  priority: LeadDeskPriority;
  startAt: string;
  endAt: string;
}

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

  static scoreTask(task: LeadDeskTask, now = new Date()): number {
    let score = (PRIORITY_WEIGHT[task.priority] ?? 2) * 25;
    if (task.dueAt) {
      const due = new Date(task.dueAt).getTime();
      const diffHours = (due - now.getTime()) / (1000 * 60 * 60);
      if (diffHours < 0) score += 60; // Overdue
      else if (diffHours <= 24) score += 40; // Due today
      else if (diffHours <= 72) score += 15;
    }
    if (task.status === 'IN_PROGRESS') score += 10;
    return score;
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
    const openTasks = tasks.filter((t) => !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status));
    const overdue = openTasks.filter((t) => t.dueAt && new Date(t.dueAt) < now);
    const prioritized = [...openTasks].sort((a, b) => this.scoreTask(b, now) - this.scoreTask(a, now));

    const todayStr = localDateString(now, timezone);
    const todaysEvents = events.filter((e) => this.eventDate(e, timezone) === todayStr);
    const openFollowUps = followUps.filter((f) => f.status === 'OPEN' || f.status === 'WAITING');

    return {
      date: todayStr,
      workingHours: {
        start: prefs?.workdayStart ?? '09:00',
        end: prefs?.workdayEnd ?? '18:00',
      },
      summary: `You have ${openTasks.length} open tasks (${overdue.length} overdue), ${todaysEvents.length} calendar events, and ${openFollowUps.length} open follow-ups.`,
      topPriorities: prioritized.slice(0, 5),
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
    const targetDate = dateStr || localDateString(new Date(), timezone);

    const startHour = Number((prefs?.workdayStart ?? '09:00').split(':')[0]) || 9;
    const endHour = Number((prefs?.workdayEnd ?? '18:00').split(':')[0]) || 18;

    const openTasks = tasks
      .filter((t) => !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status))
      .sort((a, b) => this.scoreTask(b) - this.scoreTask(a));

    const busyIntervals = events
      .filter((e) => this.eventDate(e, timezone) === targetDate)
      .map((e) => ({
        start: new Date(e.startAt).getTime(),
        end: e.endAt ? new Date(e.endAt).getTime() : new Date(e.startAt).getTime() + 60 * 60 * 1000,
      }));

    const blocks: ScheduleBlock[] = [];
    let cursorHour = startHour;

    for (const task of openTasks) {
      if (cursorHour >= endHour) break;
      while (cursorHour < endHour) {
        const slotStart = localHourToDate(targetDate, cursorHour, timezone);
        const slotEnd = new Date(slotStart.getTime() + 60 * 60 * 1000);
        const conflicts = busyIntervals.some(
          (b) => slotStart.getTime() < b.end && slotEnd.getTime() > b.start
        );
        cursorHour += 1;
        if (!conflicts) {
          blocks.push({
            taskId: task.id,
            title: task.title,
            priority: task.priority,
            startAt: slotStart.toISOString(),
            endAt: slotEnd.toISOString(),
          });
          break;
        }
      }
    }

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

  static async resolveScheduleApproval(userId: string, approvalId: string, approve: boolean) {
    const approval = await prisma.approvalRequest.findFirst({
      where: { id: approvalId, userId, actionType: 'PLAN_COMMIT' },
    });
    if (!approval) {
      throw new AppError('NOT_FOUND', 'Schedule proposal not found.', 404);
    }
    if (approval.status !== 'PENDING') {
      throw new AppError('CONFLICT', `Proposal is already ${approval.status}.`, 409);
    }

    if (!approve) {
      return prisma.approvalRequest.update({
        where: { id: approvalId },
        data: { status: 'REJECTED', resolvedAt: new Date() },
      });
    }

    const payload = approval.payload as unknown as { blocks: ScheduleBlock[] };
    const createdEvents = [];
    for (const block of payload.blocks ?? []) {
      const ev = await LeadDeskService.createCalendarEvent(userId, {
        title: `[Focus] ${block.title}`,
        eventType: 'TASK',
        startAt: block.startAt,
        endAt: block.endAt,
        allDay: false,
      });
      createdEvents.push(ev);
    }

    const updated = await prisma.approvalRequest.update({
      where: { id: approvalId },
      data: { status: 'APPROVED', resolvedAt: new Date() },
    });

    return { approval: updated, committedEvents: createdEvents };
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
    const unfinished = tasks.filter((t) => !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status));
    const overdue = unfinished.filter((t) => t.dueAt && new Date(t.dueAt) < now);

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
