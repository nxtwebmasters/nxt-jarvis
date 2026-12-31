import { describe, expect, it } from 'vitest';
import { detectIntent } from '../src/modules/assistant/intent';
import { DateContext, parseNaturalDate } from '../src/common/natural-date';

// Thursday 31 December 2026, 3:30 PM in Karachi.
const ctx: DateContext = {
  now: new Date('2026-12-31T10:30:00Z'),
  timezone: 'Asia/Karachi',
  workdayStart: '09:00',
  workdayEnd: '18:00',
};
const run = (message: string) => detectIntent(message, ctx) as any;

describe('commands that create or change things', () => {
  it.each([
    ['Jarvis, create a high-priority task in LeadDesk to review the production release tomorrow.', 'Review the production release', 'HIGH', '2027-01-01T13:00:00.000Z'],
    ['Create a task to call the bank', 'Call the bank', 'MEDIUM', undefined],
    ['add an urgent task: fix login bug by Monday at 10am', 'Fix login bug', 'URGENT', '2027-01-04T05:00:00.000Z'],
    ['Please add buy milk to my to-do list', 'Buy milk', 'MEDIUM', undefined],
    ['create a task called Prepare May report with high priority', 'Prepare May report', 'HIGH', undefined],
    ['Create a task to email Sara by end of day', 'Email Sara', 'MEDIUM', '2026-12-31T13:00:00.000Z'],
  ])('%s', (message, title, priority, dueAt) => {
    expect(run(message)).toEqual({
      kind: 'tool',
      tool: 'leaddesk.tasks.create',
      args: { title, priority, ...(dueAt ? { dueAt } : {}) },
    });
  });

  it.each([
    ['Hey Jarvis, remind me to follow up tomorrow.', 'Follow up', '2027-01-01T04:00:00.000Z'],
    ['remind me to call Ali at 5pm', 'Call Ali', '2026-12-31T12:00:00.000Z'],
    ['Remind me at 3pm to stretch', 'Stretch', '2027-01-01T10:00:00.000Z'],
    ['remind me in 20 minutes to check the oven', 'Check the oven', '2026-12-31T10:50:00.000Z'],
    ['Remind me tomorrow to call Ali at 3pm', 'Call Ali', '2027-01-01T10:00:00.000Z'],
    ['Remind me to follow up with the client tomorrow after lunch', 'Follow up with the client', '2027-01-01T09:00:00.000Z'],
  ])('%s', (message, text, at) => {
    expect(run(message)).toEqual({ kind: 'tool', tool: 'reminders.create', args: { text, at } });
  });

  it('understands repeating reminders', () => {
    expect(run('remind me every weekday at 8:30am to check email').args).toEqual({ text: 'Check email', cron: '30 8 * * 1-5' });
    expect(run('remind me to submit timesheets every Friday at 4pm').args).toEqual({ text: 'Submit timesheets', cron: '0 16 * * 5' });
    expect(run('remind me daily to drink water').args).toEqual({ text: 'Drink water', cron: '0 9 * * *' });
  });

  it('asks instead of guessing', () => {
    expect(run('remind me to call Ali').question).toMatch(/when/i);
    expect(run('create a task').question).toMatch(/called/i);
    expect(run('schedule a meeting with Sara').question).toMatch(/time/i);
  });

  it('completes, reprioritises and moves tasks', () => {
    expect(run('mark the release review as done')).toMatchObject({ tool: 'leaddesk.tasks.complete', args: { task: 'Release review' } });
    expect(run('Set the priority of release review to urgent')).toMatchObject({ args: { task: 'Release review', priority: 'URGENT' } });
    expect(run('move release review to Monday')).toMatchObject({ args: { task: 'Release review', dueAt: '2027-01-04T13:00:00.000Z' } });
  });

  it.each([
    'Jarvis, remind me to follow-up with Ali tomorrow at 3 p.m.',
    'Remind me tomorrow at 3 p.m. to follow-up with Ali.',
  ])('understands transcribed times: %s', (message) =>
    expect(run(message)).toMatchObject({ args: { text: 'Follow-up with Ali', at: '2027-01-01T10:00:00.000Z' } })
  );

  it('books meetings with a length', () => {
    expect(run('schedule a meeting with Sara tomorrow at 2pm for 30 minutes')).toEqual({
      kind: 'tool',
      tool: 'calendar.create',
      args: { title: 'Meeting with Sara', startAt: '2027-01-01T09:00:00.000Z', endAt: '2027-01-01T09:30:00.000Z' },
    });
  });

  it('books anything with a day and time', () => {
    expect(run('schedule dinner with family tomorrow at 8pm')).toMatchObject({ tool: 'calendar.create', args: { title: 'Dinner with family' } });
    expect(run('I have a dentist appointment tomorrow at 4pm')).toMatchObject({ tool: 'calendar.create', args: { title: 'Dentist appointment' } });
    expect(run('I have a headache')).toBeNull();
  });

  it('saves memories', () => {
    expect(run('Remember that I prefer important work to be scheduled in the morning.')).toMatchObject({
      tool: 'memory.save',
      args: { content: 'I prefer important work to be scheduled in the morning' },
    });
  });
});

describe('questions', () => {
  it.each([
    ['What are my outstanding tasks?', 'leaddesk.tasks.list'],
    ['Jarvis, summarize my pending LeadDesk tasks', 'leaddesk.tasks.list'],
    ['what should I prioritize?', 'leaddesk.tasks.list'],
    ['Plan my day', 'planner.propose'],
    ['Jarvis, organize my day based on my pending tasks and meetings.', 'planner.propose'],
    ['give me my morning briefing', 'planner.briefing'],
    ['what did I complete today?', 'planner.evening_review'],
    ['show me my weekly report', 'planner.weekly_review'],
    ['what meetings do I have tomorrow?', 'calendar.list'],
    ['what are my reminders?', 'reminders.list'],
    ['show my follow-ups', 'leaddesk.followups.list'],
    ['what did I discuss with Ahmed last week?', 'conversations.search'],
    ['What do you remember about my morning routine?', 'memory.search'],
  ])('%s', (message, tool) => expect(run(message)?.tool).toBe(tool));

  it('picks the right filter', () => {
    expect(run('which tasks are overdue?').args.filter).toBe('overdue');
    expect(run('show my tasks for today').args.filter).toBe('today');
    expect(run('show my high priority tasks').args.priority).toBe('HIGH');
  });

  it.each([
    'What is the capital of France?',
    'Write an email to a client about a delayed delivery',
    'What is a task queue in Redis?',
    'How do I create a task in Linux cron?',
    'Tell me a joke',
    'Explain how to schedule a pod in Kubernetes',
    'Do you think I should learn Rust?',
  ])('leaves ordinary conversation alone: %s', (message) => expect(run(message)).toBeNull());
});

describe('things Jarvis cannot do', () => {
  it.each([
    ['Please send an email to my boss saying I am sick', 'nothing was sent'],
    ['send a whatsapp message to Ali', 'nothing was sent'],
    ['text my wife that I am late', 'nothing was sent'],
    ['Can you check my unread emails?', 'no access to your email'],
    ["what's the latest news?", 'cannot follow live news'],
    ['turn off the lights', 'nothing changed'],
    ['call Ali', 'cannot make phone calls'],
    ['book a flight to Dubai', 'cannot buy, book or pay'],
    ['open Spotify', 'cannot control apps'],
    ['Who are you and what can you do?', 'I can:'],
  ])('%s', (message, text) => expect(run(message)).toMatchObject({ kind: 'reply', text: expect.stringContaining(text) }));

  it.each([
    'Write an email to my boss saying I am sick',
    'Summarise this email: the meeting moved to Monday',
    'Call me Sam from now on',
    'How does weather affect mood?',
    'Who are you quoting when you say that a good plan today beats a perfect plan next week, and why?',
    'What can you do to improve team morale in a remote company with 40 people and little budget?',
  ])('leaves this to the model: %s', (message) => expect(run(message)).toBeNull());

  it('still handles real commands that mention them', () => {
    expect(run('Create a task to send an email to Sara')).toMatchObject({ tool: 'leaddesk.tasks.create' });
    expect(run('remind me to call Ali tomorrow at 3pm')).toMatchObject({ tool: 'reminders.create' });
    expect(run('book a call with Sara tomorrow at 2pm')).toMatchObject({ tool: 'calendar.create' });
  });
});

describe('parseNaturalDate', () => {
  it('does not mistake names for dates', () => {
    expect(parseNaturalDate('Finish the May report', ctx, 'end').date).toBeNull();
    expect(parseNaturalDate('Prepare the 2027 budget', ctx, 'end').date).toBeNull();
  });
});
