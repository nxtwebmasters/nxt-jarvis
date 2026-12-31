import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma';
import { AppError } from '../src/common/errors/app-error';
import { LeadDeskAuth } from '../src/integrations/leaddesk/leaddesk.auth';
import { LeadDeskService } from '../src/integrations/leaddesk/leaddesk.service';
import { AssistantEngine, claimsAction } from '../src/modules/assistant/assistant.engine';
import { detectIntent, normaliseRequest } from '../src/modules/assistant/intent';
import { correctionIn, isFactQuestion, searchTerms } from '../src/modules/assistant/personal.intent';
import { MemoryService } from '../src/modules/memory/memory.service';
import { ModelPlan } from '../src/modules/models/model-plan';
import { openJarvisProvider } from '../src/modules/models/openjarvis.provider';
import { PersonalService } from '../src/modules/personal/personal.service';
import { RoutinesService, runsOn } from '../src/modules/personal/routines.service';
import { PlannerService } from '../src/modules/planner/planner.service';
import { toolRegistryService } from '../src/modules/tools/tool-registry.service';
import { UsersService } from '../src/modules/users/users.service';
import { WebService, bestSentences } from '../src/modules/web/web.service';

// Thursday 31 December 2026, 3:30 PM in Karachi.
const context = { now: new Date('2026-12-31T10:30:00Z'), timezone: 'Asia/Karachi', workdayStart: '09:00', workdayEnd: '18:00' };
const intent = (message: string) => detectIntent(message, context) as any;
const todo = (title: string, extra = {}) => ({ id: title, title, kind: 'TODO', dueAt: null, startAt: null, endAt: null, ...extra }) as any;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('home commands', () => {
  it.each([
    ['Add milk, eggs and bread to my shopping list', 'lists.add', { list: 'shopping', items: ['Milk', 'Eggs', 'Bread'] }],
    ["Hey Jarvis, we're out of milk.", 'lists.add', { list: 'shopping', items: ['Milk'] }],
    ['I need to buy eggs and flour tomorrow', 'lists.add', { list: 'shopping', items: ['Eggs', 'Flour'] }],
    ["What's on my shopping list?", 'lists.show', { list: 'shopping' }],
    ['take milk off my shopping list', 'lists.check', { list: 'shopping', items: ['Milk'] }],
    ['clear my packing list', 'lists.clear', { list: 'packing' }],
    ['add stretching to my morning routine', 'routines.add_steps', { routine: 'morning', steps: ['Stretching'] }],
    ['move my morning routine to 6:30am', 'routines.set_time', { routine: 'morning', time: '06:30' }],
    ['start my evening routine', 'routines.show', { routine: 'evening' }],
    ['what are my routines?', 'routines.list', {}],
    ['Plan my evening', 'planner.propose', { scope: 'personal' }],
    ['plan my personal day', 'planner.propose', { scope: 'personal' }],
    ['plan my weekend', 'planner.propose', { scope: 'personal', date: '2027-01-02' }],
    ['Good morning Jarvis', 'planner.briefing', {}],
    ['Good night', 'planner.evening_review', {}],
    ['cancel the reminder to call Ali', 'reminders.cancel', { reminder: 'call Ali' }],
    ["What's the weather in Lahore tomorrow?", 'web.weather', { dayOffset: 1, place: 'Lahore' }],
    ['will it rain tomorrow?', 'web.weather', { dayOffset: 1 }],
  ])('%s', (message, tool, args) => expect(intent(message)).toMatchObject({ kind: 'tool', tool, args }));

  it('creates routines', () => {
    expect(intent('create a morning routine at 6:30am with make bed, exercise and breakfast').args).toEqual({
      name: 'Morning routine', time: '06:30', days: '*', steps: [{ title: 'Make bed' }, { title: 'Exercise' }, { title: 'Breakfast' }],
    });
    expect(intent('create a gym routine every weekday at 6pm with warm up, weights').args).toMatchObject({ time: '18:00', days: '1-5' });
    expect(intent('create a bedtime routine').question).toMatch(/steps/);
  });

  it('sets timers to the second', () => {
    expect(intent('set a 10 minute timer').args).toEqual({ text: 'Your 10 minute timer is finished', at: '2026-12-31T10:40:00.000Z' });
    expect(intent('set a pasta timer for 90 seconds').args).toEqual({ text: 'Your pasta 90 second timer is finished', at: '2026-12-31T10:31:30.000Z' });
  });

  it('knows a personal to-do list is not a shopping list', () => {
    expect(intent('add water the plants to my personal to-do list')).toMatchObject({ tool: 'leaddesk.tasks.create', args: { title: 'Water the plants' } });
  });

  it('acts on "I bought" and "I finished" only when something matches', () => {
    expect(intent('I bought milk')).toMatchObject({ tool: 'lists.check', onlyIfMatch: true });
    expect(intent('I finished exercise')).toMatchObject({ tool: 'personal.complete', onlyIfMatch: true });
  });

  it('answers the time and does not pretend to control devices', () => {
    expect(intent('what time is it?').text).toContain('3:30');
    expect(intent('turn on the bedroom lights').text).toContain('nothing changed');
  });

  it.each(['How do I plan a routine for my dog?', 'What makes a good shopping list app?', 'Explain what a mailing list is'])(
    'leaves ordinary conversation alone: %s',
    (message) => expect(intent(message)).toBeNull()
  );
});

describe('facts and corrections', () => {
  it('recognises questions about the world, not about the user', () => {
    expect(isFactQuestion('Who is the current president of Pakistan?')).toBe(true);
    // As speech recognition really wrote them.
    expect(isFactQuestion(normaliseRequest('And Jarvis, who was the current president of Pakistan.'))).toBe(true);
    expect(isFactQuestion('Always, lose the president of Pakistan')).toBe(true);
    expect(isFactQuestion('Write a speech for the president of Pakistan')).toBe(false);
    expect(isFactQuestion('What is my favourite food?')).toBe(false);
    expect(isFactQuestion('what is 12 * 9')).toBe(false);
  });

  it('searches only for the fact', () => {
    expect(searchTerms('Always, lose the president of Pakistan')).toBe('president of Pakistan');
    expect(searchTerms('how tall is Mount Everest')).toBe('how tall is Mount Everest');
  });

  it('recognises corrections', () => {
    expect(correctionIn('No, the current president is Asif Ali Zardari', false)).toBe('The current president is Asif Ali Zardari');
    expect(correctionIn("That's wrong. The capital of Australia is Canberra", false)).toBe('The capital of Australia is Canberra');
    expect(correctionIn('No, actually the president of Pakistan is Asif Ali Zardari', false)).toBe('The president of Pakistan is Asif Ali Zardari');
    expect(correctionIn('No thanks', false)).toBeNull();
    expect(correctionIn('Actually, can you show my tasks', false)).toBeNull();
  });
});

describe('honest and quick answers', () => {
  it('notices when the model claims to have done something', () => {
    expect(claimsAction('dinner with family', '**Dinner with family** is set for 7:00 PM tonight.')).toBe(true);
    expect(claimsAction('lunch', "I've scheduled lunch for you.")).toBe(true);
    expect(claimsAction('write an email to Sara', 'Hi Sara, I have scheduled the call.')).toBe(false);
    expect(claimsAction('capital of France?', 'The capital of France is Paris.')).toBe(false);
  });

  it('gives the model only the sentences that matter', () => {
    const text = `The president of Pakistan is the head of state. ${'The office was created long ago under another name entirely. '.repeat(20)}Asif Ali Zardari is the 14th and current president.`;
    const [article] = bestSentences('Who is the current president of Pakistan?', [{ title: 'President', text, url: '' }]);
    expect(article.text).toContain('Zardari');
    expect(article.text.length).toBeLessThan(700);
  });

  it('offers the model few tools, and never deletion', () => {
    const names = toolRegistryService.forModel('put something on my shopping list').map((t: any) => t.function.name);
    expect(names).toEqual(['lists_add', 'lists_show', 'lists_check']);
    expect(toolRegistryService.forModel('task follow-up calendar remind list routine remember my day').map((t: any) => t.function.name).join()).not.toMatch(/delete|clear/);
  });
});

describe('routing between home and work', () => {
  const settings = { timezone: 'Asia/Karachi', webLookups: false };
  let prompt = '';

  async function ask(message: string) {
    let text = '';
    const result = await AssistantEngine.run({ userId: 'u', message, context, plan: ModelPlan.local('m'), history: [{ role: 'assistant', content: 'OLD MISTAKE' }], onText: (t) => (text += t) });
    return { text, ...result };
  }

  beforeEach(() => {
    vi.spyOn(UsersService, 'getSettings').mockImplementation(async () => settings as any);
    vi.spyOn(MemoryService, 'relevant').mockResolvedValue([]);
    vi.spyOn(PersonalService, 'openTodos').mockResolvedValue([todo('Fix the tap')]);
    vi.spyOn(RoutinesService, 'forDate').mockResolvedValue([]);
    vi.spyOn(openJarvisProvider, 'generate').mockImplementation(async function* (r: any) {
      prompt = JSON.stringify(r.messages);
      yield { content: 'Asif Ali Zardari.', done: true };
    } as any);
    settings.webLookups = false;
  });

  it('keeps to-dos at home when LeadDesk is not connected, or when they are personal', async () => {
    const connected = vi.spyOn(LeadDeskAuth, 'isConfigured').mockResolvedValue(false);
    const work = vi.spyOn(LeadDeskService, 'createTask').mockResolvedValue({ title: 'x', priority: 'MEDIUM', status: 'PLANNED' } as any);
    const home = vi.spyOn(PersonalService, 'create').mockImplementation(async (_u, i) => todo(i.title));
    expect((await ask('create a task to call the bank')).tool).toBe('personal.todo.add');
    connected.mockResolvedValue(true);
    expect((await ask('create a personal task to call mum')).tool).toBe('personal.todo.add');
    expect(home).toHaveBeenLastCalledWith('u', expect.objectContaining({ title: 'Call mum' }));
    expect(work).not.toHaveBeenCalled();
    expect((await ask('create a task to call the bank')).tool).toBe('leaddesk.tasks.create');
  });

  it('finishes a matching personal to-do before looking in LeadDesk', async () => {
    vi.spyOn(LeadDeskAuth, 'isConfigured').mockResolvedValue(true);
    const update = vi.spyOn(PersonalService, 'update').mockResolvedValue(todo('Fix the tap'));
    expect((await ask('mark fix the tap as done')).text).toContain('Done');
    expect(update).toHaveBeenCalledWith('u', 'Fix the tap', { isDone: true });
    expect((await ask('I finished the release notes')).tool).toBeUndefined();
  });

  it('never goes online unless the user allowed it, and says the answer may be old', async () => {
    const search = vi.spyOn(WebService, 'search');
    expect((await ask('Who is the current president of Pakistan?')).text).toContain('may be out of date');
    expect(search).not.toHaveBeenCalled();
  });

  it('answers from articles, with sources and without earlier mistakes, when lookups are on', async () => {
    settings.webLookups = true;
    vi.spyOn(WebService, 'search').mockResolvedValue([{ title: 'President of Pakistan', text: 'Zardari is the current president.', url: 'https://x' }]);
    const reply = await ask('Who is the current president of Pakistan?');
    expect(prompt).toContain('Zardari is the current president.');
    expect(prompt).not.toContain('OLD MISTAKE');
    expect(reply.text).toContain('[President of Pakistan](https://x)');
  });

  it('does not guess about current facts when the check fails', async () => {
    settings.webLookups = true;
    vi.spyOn(WebService, 'search').mockRejectedValue(new AppError('INTERNET_UNAVAILABLE', '', 503));
    expect((await ask('Who is the current president of Pakistan?')).text).toContain('rather not guess');
    expect((await ask('What is the capital of Peru?')).text).toContain('Zardari'); // the mocked model still answers
  });

  it('retries a stalled lookup once', async () => {
    const get = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('stalled'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ query: { pages: { 1: { index: 1, title: 'Peru', extract: 'Lima is the capital of Peru.' } } } })));
    expect((await WebService.search('capital of Peru'))[0].text).toContain('Lima');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('checks the subject of a correction rather than the claim', async () => {
    settings.webLookups = true;
    const search = vi.spyOn(WebService, 'search').mockResolvedValue([{ title: 'President of Pakistan', text: 'Zardari is the current president.', url: 'https://x' }]);
    const reply = await ask('No, the president of Pakistan is Arif Alvi');
    expect(search).toHaveBeenCalledWith('president of Pakistan');
    expect(prompt).not.toContain('Alvi');
    expect(reply.text).toMatch(/^I checked that\. Asif/);
  });

  it('offers to remember a correction, and never sends a personal one online', async () => {
    settings.webLookups = true;
    const search = vi.spyOn(WebService, 'search').mockResolvedValue([]);
    vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a1' } as any);
    const reply = await ask('No, my sister is called Sana');
    expect(search).not.toHaveBeenCalled();
    expect(reply.approval?.id).toBe('a1');
  });
});

describe('planning a day at home', () => {
  function setup(todos: any[], routines: any[] = []) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z')); // 1 January 01:00 in Karachi, a Friday
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ timezone: 'Asia/Karachi' } as any);
    vi.spyOn(prisma.userPreference, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.approvalRequest, 'updateMany').mockResolvedValue({ count: 0 });
    vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a', status: 'PENDING' } as any);
    vi.spyOn(PersonalService, 'openTodos').mockResolvedValue(todos);
    vi.spyOn(PersonalService, 'eventsBetween').mockResolvedValue([]);
    vi.spyOn(RoutinesService, 'forDate').mockResolvedValue(routines);
  }

  it('works without LeadDesk, after work and around routines', async () => {
    setup([todo('Tap'), todo('Laundry')], [{ name: 'Walk', time: '18:00', days: '*', isActive: true, finished: false, minutes: 30, steps: [] }]);
    vi.spyOn(LeadDeskService, 'listTasks').mockRejectedValue(new AppError('LEADDESK_NOT_CONFIGURED', '', 409));
    vi.spyOn(LeadDeskService, 'listCalendarEvents').mockResolvedValue([]);
    vi.spyOn(LeadDeskService, 'listFollowUps').mockResolvedValue([]);
    const plan = await PlannerService.proposeDailySchedule('u');
    expect(plan.blocks.map((b) => [b.title, b.startAt])).toEqual([
      ['Tap', '2027-01-01T13:30:00.000Z'],
      ['Laundry', '2027-01-01T14:00:00.000Z'],
    ]);
    expect(plan.problem).toBeUndefined();
  });

  it('leaves out what is already over today', async () => {
    setup([], [{ name: 'Walk', time: '07:00', days: '*', isActive: true, finished: false, minutes: 30, steps: [] }]);
    vi.setSystemTime(new Date('2027-01-01T09:00:00Z'));
    vi.spyOn(LeadDeskService, 'listTasks').mockRejectedValue(new AppError('LEADDESK_NOT_CONFIGURED', '', 409));
    vi.spyOn(LeadDeskService, 'listCalendarEvents').mockResolvedValue([]);
    vi.spyOn(LeadDeskService, 'listFollowUps').mockResolvedValue([]);
    expect((await PlannerService.proposeDailySchedule('u')).agenda).toEqual([]);
    expect((await PlannerService.proposeDailySchedule('u', '2027-01-02')).agenda).toHaveLength(1);
  });

  it('says so when LeadDesk is connected but not answering', async () => {
    setup([]);
    vi.spyOn(LeadDeskService, 'listTasks').mockRejectedValue(new AppError('LEADDESK_UNREACHABLE', '', 503));
    vi.spyOn(LeadDeskService, 'listCalendarEvents').mockResolvedValue([]);
    vi.spyOn(LeadDeskService, 'listFollowUps').mockResolvedValue([]);
    expect((await PlannerService.proposeDailySchedule('u')).problem).toContain('could not reach LeadDesk');
  });

  it('knows which days a routine runs', () => {
    expect([runsOn('*', '2027-01-02'), runsOn('1-5', '2027-01-02'), runsOn('0,6', '2027-01-02')]).toEqual([true, false, true]);
  });
});
