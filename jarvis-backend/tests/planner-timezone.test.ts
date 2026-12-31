import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma';
import { localDateString, localHourToDate, safeTimezone } from '../src/common/timezone';
import { LeadDeskService } from '../src/integrations/leaddesk/leaddesk.service';
import { PersonalService } from '../src/modules/personal/personal.service';
import { RoutinesService } from '../src/modules/personal/routines.service';
import { PlannerService } from '../src/modules/planner/planner.service';

const task = (id: string, extra = {}) =>
  ({ id, title: id, status: 'PLANNED', priority: 'MEDIUM', type: 'TASK', createdAt: '', updatedAt: '', ...extra }) as any;
const event = (startAt: string, endAt: string | null, allDay = false) =>
  ({ id: startAt, title: 'e', eventType: 'MEETING', startAt, endAt, allDay }) as any;

function setup(timezone: string, tasks: any[], events: any[]) {
  vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ timezone } as any);
  vi.spyOn(prisma.userPreference, 'findUnique').mockResolvedValue(null);
  vi.spyOn(prisma.approvalRequest, 'updateMany').mockResolvedValue({ count: 0 });
  vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a', status: 'PENDING' } as any);
  vi.spyOn(PersonalService, 'openTodos').mockResolvedValue([]);
  vi.spyOn(PersonalService, 'doneSince').mockResolvedValue([]);
  vi.spyOn(PersonalService, 'eventsBetween').mockResolvedValue([]);
  vi.spyOn(RoutinesService, 'forDate').mockResolvedValue([]);
  vi.spyOn(LeadDeskService, 'listTasks').mockResolvedValue(tasks);
  vi.spyOn(LeadDeskService, 'listFollowUps').mockResolvedValue([]);
  vi.spyOn(LeadDeskService, 'listCalendarEvents').mockResolvedValue(events);
}

describe('timezone helpers', () => {
  it('handles half-hour offsets, DST changes and invalid zones', () => {
    expect(localHourToDate('2027-01-01', 9, 'Asia/Kolkata').toISOString()).toBe('2027-01-01T03:30:00.000Z');
    expect(localHourToDate('2027-03-13', 9, 'America/New_York').toISOString()).toBe('2027-03-13T14:00:00.000Z');
    expect(localHourToDate('2027-03-14', 9, 'America/New_York').toISOString()).toBe('2027-03-14T13:00:00.000Z');
    expect(localHourToDate('2027-03-14', 3, 'America/New_York').toISOString()).toBe('2027-03-14T07:00:00.000Z');
    expect(localDateString(new Date('2026-12-31T20:00:00Z'), 'Asia/Karachi')).toBe('2027-01-01');
    expect(safeTimezone('Not/AZone')).toBe('UTC');
  });
});

describe('planner in the user timezone', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 01:00 on 1 January in Karachi, still 31 December in UTC.
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts at 9 AM local time on the local date and skips meetings', async () => {
    setup('Asia/Karachi', [task('1'), task('2')], [event('2027-01-01T04:00:00.000Z', '2027-01-01T05:00:00.000Z')]);
    const plan = await PlannerService.proposeDailySchedule('u');
    expect(plan.date).toBe('2027-01-01');
    // 09:00 is busy, so 10:00 and 11:00 Karachi time.
    expect(plan.blocks.map((b) => b.startAt)).toEqual(['2027-01-01T05:00:00.000Z', '2027-01-01T06:00:00.000Z']);
  });

  it('never schedules past the end of the local working day', async () => {
    setup('Asia/Karachi', Array.from({ length: 12 }, (_, i) => task(String(i))), []);
    const plan = await PlannerService.proposeDailySchedule('u');
    expect(plan.blocks).toHaveLength(9);
    expect(plan.blocks[8].endAt).toBe('2027-01-01T13:00:00.000Z');
  });

  it('plans only the time that is left, around meetings, and skips tasks already planned', async () => {
    vi.setSystemTime(new Date('2027-01-01T09:10:00Z')); // 2:10 PM in Karachi
    setup('Asia/Karachi', [task('1'), task('2'), task('3')], [
      { ...event('2027-01-01T05:00:00.000Z', '2027-01-01T06:00:00.000Z'), title: '[Focus] 1' },
      event('2027-01-01T10:00:00.000Z', '2027-01-01T10:30:00.000Z'),
      { ...event('2027-01-01T11:00:00.000Z', null, true), type: 'TASK' },
    ]);
    const plan = await PlannerService.proposeDailySchedule('u');
    expect(plan.blocks.map((b) => [b.title, b.startAt])).toEqual([
      ['2', '2027-01-01T10:30:00.000Z'],
      ['3', '2027-01-01T11:30:00.000Z'],
    ]);
  });

  it('counts events and completed tasks by local date', async () => {
    const done = task('d', { status: 'COMPLETED', completedAt: '2026-12-31T19:30:00.000Z' });
    const doneYesterday = task('y', { status: 'COMPLETED', completedAt: '2026-12-31T10:00:00.000Z' });
    setup('Asia/Karachi', [done, doneYesterday], [
      event('2026-12-31T10:00:00.000Z', null),
      event('2026-12-31T19:30:00.000Z', null),
      event('2026-12-31T18:30:00.000Z', null),
      event('2027-01-01T00:00:00.000Z', null, true),
    ]);
    expect((await PlannerService.getMorningBriefing('u')).todaysEvents).toHaveLength(2);
    expect((await PlannerService.getEveningReview('u')).completedCount).toBe(1);
  });

  it('keeps imported all-day events on their own date west of UTC', async () => {
    setup('America/New_York', [], [event('2026-12-31T00:00:00.000Z', null, true)]);
    expect((await PlannerService.getMorningBriefing('u')).todaysEvents).toHaveLength(1);
  });
});
