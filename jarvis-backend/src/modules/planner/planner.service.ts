import { PersonalItem } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { LeadDeskCalendarEvent, LeadDeskFollowUp, LeadDeskPriority, LeadDeskTask } from '../../integrations/leaddesk/leaddesk.types';
import { isOpen, scoreTask, selectTasks } from '../../integrations/leaddesk/leaddesk.tasks';
import { AppError } from '../../common/errors/app-error';
import { addDays, formatTime, localDateString, safeTimezone, wallClockToDate } from '../../common/timezone';
import { PersonalService } from '../personal/personal.service';
import { RoutinesService, runsOn } from '../personal/routines.service';

const FOCUS_PREFIX = '[Focus] ';
const WORK_BLOCK_MS = 60 * 60_000;
const PERSONAL_BLOCK_MS = 30 * 60_000;
const STEP_MS = 30 * 60_000;

export type PlanScope = 'all' | 'personal' | 'work';

export interface ScheduleBlock {
  taskId: string;
  title: string;
  priority: LeadDeskPriority;
  startAt: string;
  endAt: string;
  /** Proposals saved before personal planning existed have no source and are work. */
  source?: 'work' | 'personal';
}

/** Something already fixed on the day: a meeting, a personal event, a to-do planned earlier or a routine. */
export interface AgendaEntry {
  title: string;
  kind: 'event' | 'routine';
  startAt: string;
  endAt: string | null;
  allDay: boolean;
}

/** The user's edits to a proposal: blocks left out are dropped, and times may be moved. */
export const approvedBlocksSchema = z
  .array(z.object({ taskId: z.string(), startAt: z.string().datetime(), endAt: z.string().datetime() }))
  .min(1, 'Keep at least one block.')
  .optional();

interface WorkData {
  tasks: LeadDeskTask[];
  events: LeadDeskCalendarEvent[];
  followUps: LeadDeskFollowUp[];
  connected: boolean;
  /** Why a part is missing, so the user is not shown a falsely empty day. */
  failed: Partial<Record<WorkPart, unknown>>;
}

type WorkPart = 'tasks' | 'events' | 'followUps';
const PART_NAMES: Record<WorkPart, string> = { tasks: 'work tasks', events: 'work meetings', followUps: 'follow-ups' };
const hasCode = (err: unknown, code: string) => err instanceof AppError && err.code === code;

/** Explains which of the parts a page needs are missing. Undefined when it has them all. */
function problemWith(work: WorkData, parts: WorkPart[]): string | undefined {
  const reasons = new Map<string, string[]>();
  for (const part of parts) {
    const err = work.failed[part];
    if (!err) continue;
    const why = hasCode(err, 'LEADDESK_NOT_PERMITTED')
      ? "LeadDesk does not let Jarvis's access token see them"
      : hasCode(err, 'LEADDESK_API_ERROR')
        ? 'LeadDesk refused my request (check your token on the LeadDesk page)'
        : 'I could not reach LeadDesk';
    reasons.set(why, [...(reasons.get(why) ?? []), PART_NAMES[part]]);
  }
  const text = [...reasons].map(([why, names]) => `Your ${names.join(' and ')} are missing here: ${why}.`).join(' ');
  return text || undefined;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export class PlannerService {
  private static async getTimezone(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    return safeTimezone(user?.timezone);
  }

  /** Work from LeadDesk. Personal planning still works when it is not connected or not running. */
  private static async getWork(userId: string): Promise<WorkData> {
    const failed: WorkData['failed'] = {};
    const load = <T>(part: WorkPart, request: Promise<T[]>): Promise<T[]> =>
      request.catch((err) => {
        failed[part] = err;
        return [];
      });
    const [tasks, events, followUps] = await Promise.all([
      load('tasks', LeadDeskService.listTasks(userId)),
      load('events', LeadDeskService.listCalendarEvents(userId)),
      load('followUps', LeadDeskService.listFollowUps(userId)),
    ]);
    if (hasCode(failed.tasks, 'LEADDESK_NOT_CONFIGURED')) return { tasks: [], events: [], followUps: [], connected: false, failed: {} };
    return { tasks, events, followUps, connected: true, failed };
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

  private static async personalEvents(userId: string, date: string, timezone: string): Promise<LeadDeskCalendarEvent[]> {
    const items = await PersonalService.eventsBetween(userId, this.at(date, '00:00', timezone), this.at(addDays(date, 1), '00:00', timezone));
    return items.map((i) => ({
      id: i.id,
      title: i.title,
      type: 'PERSONAL' as const,
      startAt: i.startAt!.toISOString(),
      endAt: i.endAt?.toISOString() ?? null,
      allDay: false,
    }));
  }

  private static at(date: string, hhmm: string, timezone: string): Date {
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = hhmm.split(':').map(Number);
    return wallClockToDate({ year, month, day, hour, minute }, timezone);
  }

  private static appointmentsOn(work: WorkData, personal: LeadDeskCalendarEvent[], date: string, timezone: string) {
    return [...work.events.filter((e) => this.isAppointment(e) && this.eventDate(e, timezone) === date), ...personal].sort((a, b) =>
      a.startAt.localeCompare(b.startAt)
    );
  }

  static scoreTask(task: LeadDeskTask, now = new Date()): number {
    return scoreTask(task, now);
  }

  static async listEvents(userId: string, dateStr?: string) {
    const [work, timezone] = await Promise.all([this.getWork(userId), this.getTimezone(userId)]);
    const date = dateStr ?? localDateString(new Date(), timezone);
    const personal = await this.personalEvents(userId, date, timezone);
    return { date, events: this.appointmentsOn(work, personal, date, timezone), problem: problemWith(work, ['events']) };
  }

  static async getMorningBriefing(userId: string) {
    const [work, prefs, timezone, todos, allRoutines] = await Promise.all([
      this.getWork(userId),
      prisma.userPreference.findUnique({ where: { userId } }),
      this.getTimezone(userId),
      PersonalService.openTodos(userId),
      RoutinesService.forDate(userId),
    ]);

    const now = new Date();
    const todayStr = localDateString(now, timezone);
    const openTasks = selectTasks(work.tasks, { filter: 'open' }, timezone, now);
    const overdue = selectTasks(work.tasks, { filter: 'overdue' }, timezone, now);
    const todaysEvents = this.appointmentsOn(work, await this.personalEvents(userId, todayStr, timezone), todayStr, timezone);
    const openFollowUps = work.followUps.filter((f) => f.status === 'OPEN' || f.status === 'WAITING');
    const routines = allRoutines.filter((r) => r.dueToday);
    const pendingRoutines = routines.filter((r) => !r.finished);

    const personal = [
      pendingRoutines.length && count(pendingRoutines.length, 'routine'),
      todos.length && count(todos.length, 'personal to-do'),
    ].filter(Boolean);
    const parts = [
      work.connected && !work.failed.tasks
        ? `You have ${count(openTasks.length, 'open task')} (${overdue.length} overdue), ` +
          (work.failed.followUps
            ? `and ${count(todaysEvents.length, 'calendar event')} today.`
            : `${count(todaysEvents.length, 'calendar event')} today, and ${count(openFollowUps.length, 'open follow-up')}.`) +
          (openTasks.length ? ` Your top priority is "${openTasks[0].title}".` : '')
        : `You have ${count(todaysEvents.length, 'event')} today.`,
      personal.length ? `At home: ${personal.join(' and ')}.` : '',
      pendingRoutines.length ? `Next routine: ${pendingRoutines[0].name}, ${formatTime(this.at(todayStr, pendingRoutines[0].time, timezone), timezone)}.` : '',
      problemWith(work, ['tasks', 'events', 'followUps']) ?? '',
    ];

    return {
      date: todayStr,
      workingHours: {
        start: prefs?.workdayStart ?? '09:00',
        end: prefs?.workdayEnd ?? '18:00',
      },
      workConnected: work.connected,
      summary: parts.filter(Boolean).join(' '),
      topPriorities: openTasks.slice(0, 5),
      overdueTasks: overdue,
      todaysEvents,
      openFollowUps: openFollowUps.slice(0, 5),
      todos: todos.slice(0, 8),
      routines,
    };
  }

  /**
   * Fits work into working hours and personal to-dos into the rest of the day,
   * around meetings, personal events and routines.
   */
  static async proposeDailySchedule(userId: string, dateStr?: string, scope: PlanScope = 'all') {
    const [work, prefs, timezone, todos] = await Promise.all([
      this.getWork(userId),
      prisma.userPreference.findUnique({ where: { userId } }),
      this.getTimezone(userId),
      PersonalService.openTodos(userId),
    ]);
    const now = new Date();
    const date = dateStr || localDateString(now, timezone);
    const at = (hhmm: string) => this.at(date, hhmm, timezone).getTime();
    const routines = (await RoutinesService.forDate(userId, date)).filter((r) => r.isActive && runsOn(r.days, date) && !r.finished);

    const events = this.appointmentsOn(work, await this.personalEvents(userId, date, timezone), date, timezone);
    const agenda: AgendaEntry[] = [
      ...events.map((e) => ({ title: e.title, kind: 'event' as const, startAt: e.startAt, endAt: e.endAt ?? null, allDay: e.allDay })),
      ...routines.map((r) => ({
        title: r.name,
        kind: 'routine' as const,
        startAt: new Date(at(r.time)).toISOString(),
        endAt: new Date(at(r.time) + r.minutes * 60_000).toISOString(),
        allDay: false,
      })),
    ]
      .filter((e) => e.allDay || Date.parse(e.endAt ?? e.startAt) + (e.endAt ? 0 : WORK_BLOCK_MS) > now.getTime())
      .sort((a, b) => a.startAt.localeCompare(b.startAt));

    const busy = agenda
      .filter((e) => !e.allDay)
      .map((e) => {
        const start = new Date(e.startAt).getTime();
        return { start, end: e.endAt ? new Date(e.endAt).getTime() : start + WORK_BLOCK_MS };
      });
    // Never plan time that has already passed.
    const earliest = Math.ceil(now.getTime() / STEP_MS) * STEP_MS;
    const fill = (windows: Array<[number, number]>, items: Array<Omit<ScheduleBlock, 'startAt' | 'endAt'>>, length: number) => {
      const queue = [...items];
      const blocks: ScheduleBlock[] = [];
      for (const [from, to] of windows) {
        let cursor = Math.max(from, earliest);
        while (queue.length && cursor + length <= to) {
          const end = cursor + length;
          if (busy.some((b) => cursor < b.end && end > b.start)) {
            cursor += STEP_MS;
            continue;
          }
          blocks.push({ ...queue.shift()!, startAt: new Date(cursor).toISOString(), endAt: new Date(end).toISOString() });
          cursor = end;
        }
      }
      return blocks;
    };

    const workStart = at(prefs?.workdayStart ?? '09:00');
    const workEnd = at(prefs?.workdayEnd ?? '18:00');
    const isWorkday = runsOn(prefs?.workDays ?? '1-5', date);
    const alreadyPlanned = new Set(
      events.filter((e) => e.title.startsWith(FOCUS_PREFIX)).map((e) => e.title.slice(FOCUS_PREFIX.length))
    );
    const openWork = work.tasks
      .filter((t) => isOpen(t) && !alreadyPlanned.has(t.title))
      .sort((a, b) => scoreTask(b, now) - scoreTask(a, now));
    const planWork = scope === 'work' || (scope === 'all' && isWorkday);
    const workBlocks = planWork
      ? fill([[workStart, workEnd]], openWork.map((t) => ({ taskId: t.id, title: t.title, priority: t.priority, source: 'work' as const })), WORK_BLOCK_MS)
      : [];

    const dayStart = at(prefs?.dayStart ?? '07:00');
    const dayEnd = at(prefs?.dayEnd ?? '22:30');
    const personalWindows: Array<[number, number]> = isWorkday ? [[dayStart, workStart], [workEnd, dayEnd]] : [[dayStart, dayEnd]];
    busy.push(...workBlocks.map((b) => ({ start: Date.parse(b.startAt), end: Date.parse(b.endAt) })));
    const openTodos = todos.filter((t) => !t.startAt || localDateString(t.startAt, timezone) !== date);
    // After-work time comes first: few people want errands before the office.
    const windows = isWorkday ? [personalWindows[1], personalWindows[0]] : personalWindows;
    const personalBlocks =
      scope === 'work'
        ? []
        : fill(windows, openTodos.map((t) => ({ taskId: t.id, title: t.title, priority: 'MEDIUM' as const, source: 'personal' as const })), PERSONAL_BLOCK_MS);

    const blocks = [...workBlocks, ...personalBlocks].sort((a, b) => a.startAt.localeCompare(b.startAt));
    const keptHere = workBlocks.length && hasCode(work.failed.events, 'LEADDESK_NOT_PERMITTED') ? 'Work blocks will be saved in Jarvis instead of your LeadDesk calendar.' : '';
    const problem = [problemWith(work, scope === 'personal' ? ['events'] : ['tasks', 'events']), keptHere].filter(Boolean).join(' ') || undefined;
    const base = { date, blocks, agenda, problem };
    if (!blocks.length) {
      return { ...base, approvalId: null, status: 'EMPTY' as const, reason: this.whyEmpty(scope, isWorkday, openWork.length, openTodos.length, work) };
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
        description: `Proposed daily schedule for ${date} (${count(blocks.length, 'block')}).`,
        payload: { date, blocks } as any,
      },
    });
    return { ...base, approvalId: approval.id, status: approval.status };
  }

  private static whyEmpty(scope: PlanScope, isWorkday: boolean, openWork: number, openTodos: number, work: WorkData): string {
    const workHidden = openWork > 0 && scope !== 'work' && !(scope === 'all' && isWorkday);
    if (openTodos && scope !== 'work') return 'There is no free time left on that day.';
    if (workHidden && !isWorkday) return `It is a day off and you have no personal to-dos. To plan your ${count(openWork, 'work task')} anyway, say "plan my work day".`;
    if (openWork && scope !== 'personal') return 'There is no free working time left on that day.';
    if (scope === 'work' && !work.connected) return 'LeadDesk is not connected, so I have no work tasks to plan.';
    return 'You have no open to-dos to schedule. Add some, for example "add fix the kitchen tap to my to-do list".';
  }

  /** Adds approved blocks to the day, skipping any that an earlier attempt already added. */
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
    let keptHere = false;
    for (const block of blocks) {
      if (committed.includes(block.taskId)) continue;
      if (block.source === 'personal') {
        await prisma.personalItem.updateMany({
          where: { id: block.taskId, userId },
          data: { startAt: new Date(block.startAt), endAt: new Date(block.endAt) },
        });
      } else {
        const title = `${FOCUS_PREFIX}${block.title}`.slice(0, 180);
        try {
          await LeadDeskService.createCalendarEvent(userId, {
            title,
            eventType: 'TASK',
            startAt: block.startAt,
            endAt: block.endAt,
            allDay: false,
          });
        } catch (err) {
          // The token may not write to the LeadDesk calendar. The time is still worth reserving; the task stays in LeadDesk.
          if (!hasCode(err, 'LEADDESK_NOT_PERMITTED')) throw err;
          await PersonalService.create(userId, { kind: 'EVENT', title, startAt: block.startAt, endAt: block.endAt });
          keptHere = true;
        }
      }
      committed.push(block.taskId);
      await prisma.approvalRequest.update({
        where: { id: approvalId },
        data: { payload: { ...payload, committed } as any },
      });
    }
    return { date: payload.date, blocks, keptHere };
  }

  static async getEveningReview(userId: string) {
    const [work, timezone, todos] = await Promise.all([this.getWork(userId), this.getTimezone(userId), PersonalService.openTodos(userId)]);
    const now = new Date();
    const todayStr = localDateString(now, timezone);
    const [personalDone, allRoutines] = await Promise.all([
      PersonalService.doneSince(userId, this.at(todayStr, '00:00', timezone)),
      RoutinesService.forDate(userId),
    ]);

    const completedToday = work.tasks.filter(
      (t) =>
        t.status === 'COMPLETED' &&
        t.completedAt &&
        localDateString(new Date(t.completedAt), timezone) === todayStr
    );
    const unfinished = selectTasks(work.tasks, { filter: 'open' }, timezone, now);
    const overdue = selectTasks(work.tasks, { filter: 'overdue' }, timezone, now);

    return {
      date: todayStr,
      workConnected: work.connected,
      problem: problemWith(work, ['tasks']),
      completedCount: completedToday.length,
      unfinishedCount: unfinished.length,
      overdueCount: overdue.length,
      completedToday,
      carryForwardSuggestions: unfinished.slice(0, 5),
      personalDone: personalDone as PersonalItem[],
      personalOpen: todos.slice(0, 5),
      personalOpenCount: todos.length,
      routines: allRoutines.filter((r) => r.dueToday),
    };
  }

  static async getWeeklyReview(userId: string) {
    return LeadDeskService.getWeeklyReport(userId);
  }
}
