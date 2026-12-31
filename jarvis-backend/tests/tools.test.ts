import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma';
import { matchTask, selectTasks } from '../src/integrations/leaddesk/leaddesk.tasks';
import { LeadDeskAuth } from '../src/integrations/leaddesk/leaddesk.auth';
import { LeadDeskService } from '../src/integrations/leaddesk/leaddesk.service';
import { AssistantEngine } from '../src/modules/assistant/assistant.engine';
import { ApprovalsService } from '../src/modules/approvals/approvals.service';
import { MemoryService } from '../src/modules/memory/memory.service';
import { ModelPlan } from '../src/modules/models/model-plan';
import { openJarvisProvider } from '../src/modules/models/openjarvis.provider';
import { nextRun } from '../src/common/cron';
import { toolRegistryService } from '../src/modules/tools/tool-registry.service';
import { UsersService } from '../src/modules/users/users.service';
import { AppError } from '../src/common/errors/app-error';

const context = { now: new Date('2026-12-31T10:30:00Z'), timezone: 'Asia/Karachi', workdayStart: '09:00', workdayEnd: '18:00' };
const task = (title: string, extra = {}) =>
  ({ id: title, title, status: 'PLANNED', priority: 'MEDIUM', type: 'TASK', createdAt: '', updatedAt: '', ...extra }) as any;

async function ask(message: string, extra = {}) {
  let text = '';
  const result = await AssistantEngine.run({
    userId: 'u', message, context, plan: ModelPlan.local('m'), history: [], onText: (t) => (text += t), ...extra,
  });
  return { text, ...result };
}

beforeEach(() => {
  vi.spyOn(UsersService, 'getSettings').mockResolvedValue({ timezone: 'Asia/Karachi' } as any);
  vi.spyOn(LeadDeskAuth, 'isConfigured').mockResolvedValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe('assistant engine', () => {
  it('reports only what LeadDesk confirmed', async () => {
    const create = vi.spyOn(LeadDeskService, 'createTask').mockResolvedValue(task('Review release', { priority: 'HIGH' }));
    const reply = await ask('create a high priority task to review release');
    expect(create).toHaveBeenCalledWith('u', expect.objectContaining({ title: 'Review release', priority: 'HIGH' }));
    expect(reply.text).toContain('Created in LeadDesk');
  });

  it('never claims success when LeadDesk fails', async () => {
    vi.spyOn(LeadDeskService, 'createTask').mockRejectedValue(new AppError('LEADDESK_UNREACHABLE', 'down', 503));
    const reply = await ask('create a task to call the bank');
    expect(reply.text).toContain('nothing was changed');
    expect(reply.text).not.toContain('Created');
  });

  it('asks for confirmation when the model, not the user, chose to change something', async () => {
    vi.spyOn(openJarvisProvider, 'generate').mockImplementation(async function* () {
      yield { content: '', done: true, toolCalls: [{ name: 'leaddesk_tasks_create', arguments: { title: 'Call Ali', due: 'tomorrow 3pm' } }] };
    } as any);
    const create = vi.spyOn(LeadDeskService, 'createTask');
    const approval = vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a1' } as any);
    const reply = await ask('I really must get that task about calling Ali written down tomorrow');
    expect(create).not.toHaveBeenCalled();
    expect(reply.approval?.id).toBe('a1');
    // The model invented 3pm; the user only said tomorrow, so it is due at the end of the working day.
    expect((approval.mock.calls[0][0] as any).data.payload.dueAt).toBe('2027-01-01T13:00:00.000Z');
  });

  it('does not let an agent use tools outside its list', async () => {
    const create = vi.spyOn(LeadDeskService, 'createTask');
    const reply = await ask('create a task to call the bank', { allowedTools: ['memory.search'] });
    expect(create).not.toHaveBeenCalled();
    expect(reply.text).toContain('cannot do that');
  });

  it('gives relevant memories to the model in conversation', async () => {
    vi.spyOn(MemoryService, 'relevant').mockResolvedValue([{ content: 'I drink green tea' }] as any);
    let prompt = '';
    vi.spyOn(openJarvisProvider, 'generate').mockImplementation(async function* (r: any) {
      prompt = r.messages[0].content;
      yield { content: 'Tea', done: true };
    } as any);
    await ask('Suggest something to drink');
    expect(prompt).toContain('I drink green tea');
  });
});

describe('approvals', () => {
  it('cannot run the same request twice', async () => {
    vi.spyOn(prisma.approvalRequest, 'findFirst').mockResolvedValue({ id: 'a', status: 'PENDING', createdAt: new Date() } as any);
    vi.spyOn(prisma.approvalRequest, 'updateMany').mockResolvedValue({ count: 0 });
    vi.spyOn(prisma.approvalRequest, 'findUnique').mockResolvedValue({ status: 'APPROVED' } as any);
    const run = vi.spyOn(toolRegistryService, 'runApproved');
    await expect(ApprovalsService.approve('u', 'a')).rejects.toThrow(/already approved/);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('task matching', () => {
  const tasks = [task('Release review'), task('Release notes'), task('Call bank', { status: 'COMPLETED' })];
  it('changes a task only when exactly one matches', () => {
    expect(matchTask(tasks, 'the release review').title).toBe('Release review');
    expect(() => matchTask(tasks, 'release')).toThrow(/More than one/);
    expect(() => matchTask(tasks, 'call bank')).toThrow(/could not find/);
  });

  it('filters by local day', () => {
    const now = new Date('2026-12-31T10:30:00Z');
    const list = [task('late', { dueAt: '2026-12-30T10:00:00Z' }), task('tonight', { dueAt: '2026-12-31T18:59:00Z' }), task('after midnight', { dueAt: '2026-12-31T19:30:00Z' })];
    expect(selectTasks(list, { filter: 'today' }, 'Asia/Karachi', now).map((t) => t.title).sort()).toEqual(['late', 'tonight']);
    expect(selectTasks(list, { filter: 'overdue' }, 'Asia/Karachi', now).map((t) => t.title)).toEqual(['late']);
  });
});

describe('schedules', () => {
  it('run at the local time', () => {
    expect(nextRun('0 8 * * *', 'Asia/Karachi', new Date('2026-12-31T10:00:00Z')).toISOString()).toBe('2027-01-01T03:00:00.000Z');
    expect(() => nextRun('daily', 'Asia/Karachi')).toThrow(/five parts/);
    expect(() => nextRun('99 8 * * *', 'Asia/Karachi')).toThrow(/not a valid/);
  });
});
