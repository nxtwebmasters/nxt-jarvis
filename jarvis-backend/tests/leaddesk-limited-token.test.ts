import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma';
import { LeadDeskAuth } from '../src/integrations/leaddesk/leaddesk.auth';
import { LeadDeskService } from '../src/integrations/leaddesk/leaddesk.service';
import { PersonalService } from '../src/modules/personal/personal.service';
import { RoutinesService } from '../src/modules/personal/routines.service';
import { PlannerService } from '../src/modules/planner/planner.service';

/** The complete list of what LeadDesk's own auth middleware allows an extension token to do. */
const ALLOWED: Array<[string, RegExp]> = [
  ['GET', /^\/auth\/me$/],
  ['GET', /^\/orgs\/my$/],
  ['POST', /^\/(inbox|notes|tasks)$/],
  ['POST', /^\/meetings(\/ingest)?$/],
  ['GET', /^\/tasks(\/[^/]+)?$/],
];
const REFUSED = 'This extension token does not allow that action.';
const task = { id: 't1', title: 'Send invoice', status: 'PLANNED', priority: 'HIGH', dueAt: null };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), toFake: ['Date'] });
  vi.spyOn(LeadDeskAuth, 'getCredentials').mockResolvedValue({ apiUrl: 'http://ld/api/v1', extensionToken: 'x' } as any);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace('/api/v1', '');
    if (!ALLOWED.some(([method, pattern]) => method === init.method && pattern.test(path))) {
      return json(403, { success: false, error: { code: 'FORBIDDEN', message: REFUSED } });
    }
    return json(200, { success: true, data: init.method === 'GET' ? { tasks: [task] } : { task } });
  });
  vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as any);
  vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ timezone: 'UTC' } as any);
  vi.spyOn(prisma.userPreference, 'findUnique').mockResolvedValue(null);
  vi.spyOn(prisma.approvalRequest, 'updateMany').mockResolvedValue({ count: 0 });
  vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a', status: 'PENDING' } as any);
  vi.spyOn(prisma.approvalRequest, 'update').mockResolvedValue({} as any);
  vi.spyOn(PersonalService, 'openTodos').mockResolvedValue([]);
  vi.spyOn(PersonalService, 'doneSince').mockResolvedValue([]);
  vi.spyOn(PersonalService, 'eventsBetween').mockResolvedValue([]);
  vi.spyOn(RoutinesService, 'forDate').mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a LeadDesk token that may only read and add tasks', () => {
  it('still lists and creates tasks', async () => {
    expect(await LeadDeskService.listTasks('u')).toHaveLength(1);
    expect((await LeadDeskService.createTask('u', { title: 'Send invoice' })).title).toBe('Send invoice');
  });

  it('explains a refusal in plain words, naming what was refused', async () => {
    await expect(LeadDeskService.updateTask('u', 't1', {})).rejects.toMatchObject({
      code: 'LEADDESK_NOT_PERMITTED',
      message: expect.stringMatching(/change tasks, so nothing was changed/),
    });
    await expect(LeadDeskService.getWeeklyReport('u')).rejects.toThrow(/see your weekly report/);
    await expect(LeadDeskService.createCalendarEvent('u', {})).rejects.toThrow(/personal event/);
  });

  it('leaves other refusals alone', async () => {
    vi.stubGlobal('fetch', async () => json(403, { error: { code: 'FORBIDDEN', message: 'You are not in that organisation.' } }));
    await expect(LeadDeskService.listTasks('u')).rejects.toMatchObject({ code: 'LEADDESK_API_ERROR' });
  });

  it('keeps tasks in the briefing and says what is missing', async () => {
    const { summary, topPriorities } = await PlannerService.getMorningBriefing('u');
    expect(topPriorities).toHaveLength(1);
    expect(summary).toContain('1 open task (0 overdue), and 0 calendar events today.');
    expect(summary).toContain('Your work meetings and follow-ups are missing here');
    expect(summary).not.toContain('open follow-up');
  });

  it('does not warn the evening review, which only needs tasks', async () => {
    expect(await PlannerService.getEveningReview('u')).toMatchObject({ unfinishedCount: 1, problem: undefined });
  });

  it('plans work and reserves the time in Jarvis', async () => {
    const plan = await PlannerService.proposeDailySchedule('u');
    expect(plan.blocks.map((b) => b.title)).toEqual(['Send invoice']);
    expect(plan.problem).toMatch(/work meetings are missing.*saved in Jarvis/);

    const create = vi.spyOn(PersonalService, 'create').mockResolvedValue({} as any);
    const result = await PlannerService.commitBlocks('u', 'a', { date: plan.date, blocks: plan.blocks });
    expect(result.keptHere).toBe(true);
    expect(create).toHaveBeenCalledWith('u', expect.objectContaining({ kind: 'EVENT', title: '[Focus] Send invoice' }));
  });

  it('does not plan the same task twice', async () => {
    vi.spyOn(PersonalService, 'eventsBetween').mockResolvedValue([
      { id: 'e', title: '[Focus] Send invoice', startAt: new Date('2027-01-01T09:00:00Z'), endAt: new Date('2027-01-01T10:00:00Z') },
    ] as any);
    expect((await PlannerService.proposeDailySchedule('u')).blocks).toEqual([]);
  });
});
