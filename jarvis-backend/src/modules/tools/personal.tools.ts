import { PersonalItem } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import { parseNaturalDate } from '../../common/natural-date';
import { matchTitles } from '../../common/text-match';
import { formatDateTime, formatTime, wallClockToDate } from '../../common/timezone';
import { PersonalService } from '../personal/personal.service';
import { RoutinesService } from '../personal/routines.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { WebService } from '../web/web.service';
import { JarvisTool } from './tool.types';

type RoutineView = Awaited<ReturnType<typeof RoutinesService.forDate>>[number];

const text = (description: string) => ({ type: 'string', description });
const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: 'object', properties, required });
const items = z.preprocess((v) => (typeof v === 'string' ? v.split(/\s*,\s*/) : v), z.array(z.string().trim().min(1).max(300)).min(1).max(50));
const bullets = (list: string[]) => list.map((i) => `- ${i}`).join('\n');

const DAY_NAMES: Record<string, string> = { '*': 'every day', '1-5': 'on weekdays', '0,6': 'at weekends' };
const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const daysLabel = (days: string) => DAY_NAMES[days] ?? (WEEKDAYS[Number(days)] ? `on ${WEEKDAYS[Number(days)]}` : 'on chosen days');

export function clockLabel(hhmm: string): string {
  const [hour, minute] = hhmm.split(':').map(Number);
  return formatTime(wallClockToDate({ year: 2026, month: 1, day: 1, hour, minute }, 'UTC'), 'UTC');
}

export const todoLine = (t: Pick<PersonalItem, 'title' | 'dueAt'>, tz: string) =>
  `- **${t.title}**${t.dueAt ? ` (${t.dueAt < new Date() ? '**overdue**, ' : 'due '}${formatDateTime(t.dueAt, tz)})` : ''}`;

export const routineLines = (r: RoutineView) => r.steps.map((s) => `- ${s.done ? '✓ ' : ''}${s.title}`).join('\n');

export interface PersonalMatch {
  title: string;
  complete: () => Promise<string>;
  todo?: PersonalItem;
}

/** To-dos, whole routines and today's routine steps that match what the user called them. */
export async function findPersonal(userId: string, description: string): Promise<PersonalMatch[]> {
  const [todos, routines] = await Promise.all([PersonalService.openTodos(userId), RoutinesService.forDate(userId)]);
  const candidates: PersonalMatch[] = [
    ...todos.map((t) => ({
      title: t.title,
      todo: t,
      complete: async () => {
        await PersonalService.update(userId, t.id, { isDone: true });
        return `Done: **${t.title}**.`;
      },
    })),
    ...(/\broutine\b/i.test(description)
      ? routines.map((r) => ({
          title: r.name,
          complete: async () => {
            await RoutinesService.check(userId, r.id, null, true);
            return `Your ${r.name.toLowerCase()} is done for today. Well done.`;
          },
        }))
      : routines
          .filter((r) => r.dueToday)
          .flatMap((r) =>
            r.steps
              .filter((s) => !s.done)
              .map((s) => ({
                title: s.title,
                complete: async () => {
                  const { left } = await RoutinesService.check(userId, r.id, s.id, true);
                  return left ? `Done: **${s.title}**. ${left} left in your ${r.name.toLowerCase()}.` : `Done: **${s.title}**. That finishes your ${r.name.toLowerCase()}.`;
                },
              }))
          )),
  ];
  return matchTitles(candidates, description);
}

async function onePersonal(userId: string, description: string): Promise<PersonalMatch> {
  const matches = await findPersonal(userId, description);
  if (matches.length === 1) return matches[0];
  throw new AppError(
    'NOT_FOUND',
    matches.length
      ? `More than one thing matches "${description}". Nothing was changed. Which one do you mean?\n\n${bullets(matches.slice(0, 6).map((m) => m.title))}`
      : `I could not find "${description}" in your to-dos or today's routines. Nothing was changed.`,
    404
  );
}

const base = { category: 'personal' as const, requiresApproval: false };

export const personalTools: JarvisTool[] = [
  {
    ...base,
    name: 'lists.add',
    access: 'write',
    description: 'Add things to a personal list, such as the shopping list.',
    parameters: object({ list: text('List name, for example shopping'), items: { type: 'array', items: { type: 'string' }, description: 'Things to add' } }, ['items']),
    inputSchema: z.object({ list: z.string().trim().min(1).max(60).default('shopping'), items }),
    execute: (userId, a) => PersonalService.addToList(userId, a.list, a.items),
    describe: (a) => `Add ${a.items.join(', ')} to your ${a.list} list`,
    render: (r) =>
      [
        r.added.length ? `Added to your ${r.list} list: **${r.added.join('**, **')}**.` : '',
        r.already.length ? `Already on it: ${r.already.join(', ')}.` : '',
        `${r.items.length} item${r.items.length === 1 ? '' : 's'} on the list.`,
      ].filter(Boolean).join(' '),
  },
  {
    ...base,
    name: 'lists.show',
    access: 'read',
    description: 'Show a personal list, such as the shopping list.',
    parameters: object({ list: text('List name') }),
    inputSchema: z.object({ list: z.string().trim().max(60).optional() }),
    execute: (userId, a) => PersonalService.listItems(userId, a.list),
    render: (found: PersonalItem[], a) => {
      if (!found.length) return a.list ? `Your ${a.list} list is empty.` : 'You have no lists yet. Try "add milk and eggs to my shopping list".';
      const names = [...new Set(found.map((i) => i.list!))];
      return names.map((n) => `Your ${n} list:\n\n${bullets(found.filter((i) => i.list === n).map((i) => i.title))}`).join('\n\n');
    },
  },
  {
    ...base,
    name: 'lists.check',
    access: 'write',
    description: 'Tick things off a personal list.',
    parameters: object({ list: text('List name'), items: { type: 'array', items: { type: 'string' }, description: 'Things to tick off' } }, ['items']),
    inputSchema: z.object({ list: z.string().trim().min(1).max(60).default('shopping'), items }),
    matches: async (userId, a) => {
      const open = await PersonalService.listItems(userId, a.list);
      return a.items.some((i: string) => matchTitles(open, i).length === 1);
    },
    execute: (userId, a) => PersonalService.checkOff(userId, a.list, a.items),
    describe: (a) => `Tick ${a.items.join(', ')} off your ${a.list} list`,
    render: (r) =>
      [
        r.done.length ? `Ticked off: **${r.done.join('**, **')}**. ${r.left} left on your ${r.list} list.` : '',
        r.missing.length ? `I could not find ${r.missing.join(', ')} on your ${r.list} list.` : '',
      ].filter(Boolean).join(' '),
  },
  {
    ...base,
    name: 'lists.clear',
    access: 'write',
    requiresApproval: true,
    description: 'Remove everything from a personal list.',
    parameters: object({ list: text('List name') }, ['list']),
    inputSchema: z.object({ list: z.string().trim().min(1).max(60) }),
    execute: (userId, a) => PersonalService.clearList(userId, a.list),
    describe: (a) => `Remove everything from your ${a.list} list`,
    render: (r) => (r.count ? `Your ${r.list} list is now empty.` : `Your ${r.list} list was already empty.`),
  },
  {
    ...base,
    name: 'personal.todo.add',
    access: 'write',
    description: 'Add a personal or household to-do.',
    parameters: object({ title: text('What to do') }, ['title']),
    inputSchema: z.object({ title: z.string().trim().min(1).max(300), dueAt: z.string().datetime().optional() }),
    fromModel: (a, ctx) => {
      const { date } = parseNaturalDate(ctx.message, ctx, 'end');
      return { title: a.title, ...(date ? { dueAt: date.toISOString() } : {}) };
    },
    execute: (userId, a) => PersonalService.create(userId, { kind: 'TODO', title: a.title, dueAt: a.dueAt }),
    describe: (a, tz) => `Add the personal to-do "${a.title}"${a.dueAt ? `, due ${formatDateTime(a.dueAt, tz)}` : ''}`,
    render: (t: PersonalItem, _a, tz) => `Added to your personal to-dos:\n\n${todoLine(t, tz)}`,
  },
  {
    ...base,
    name: 'personal.todo.list',
    access: 'read',
    description: 'List personal and household to-dos.',
    parameters: object(),
    inputSchema: z.object({ filter: z.enum(['open', 'overdue', 'today', 'completed']).catch('open') }),
    execute: async (userId, a) => {
      if (a.filter === 'completed') return PersonalService.doneSince(userId, new Date(Date.now() - 7 * 24 * 3_600_000));
      const todos = await PersonalService.openTodos(userId);
      const limit = a.filter === 'overdue' ? Date.now() : Date.now() + 24 * 3_600_000;
      return a.filter === 'open' ? todos : todos.filter((t) => t.dueAt && t.dueAt.getTime() <= limit);
    },
    render: (todos: PersonalItem[], a, tz) =>
      todos.length
        ? `${a.filter === 'completed' ? 'Personal to-dos done this week' : 'Your personal to-dos'}:\n\n${todos.slice(0, 20).map((t) => (a.filter === 'completed' ? `- ${t.title}` : todoLine(t, tz))).join('\n')}`
        : a.filter === 'open'
          ? 'You have no personal to-dos.'
          : 'No personal to-dos there.',
  },
  {
    ...base,
    name: 'personal.todo.change',
    access: 'write',
    description: 'Change when a personal to-do is due.',
    parameters: object({ item: text('The to-do') }, ['item']),
    inputSchema: z.object({ item: z.string().min(1), dueAt: z.string().datetime() }),
    fromModel: (a, ctx) => {
      const { date } = parseNaturalDate(ctx.message, ctx, 'end');
      return date ? { item: a.item, dueAt: date.toISOString() } : { clarify: 'When should it be due?' };
    },
    execute: async (userId, a) => {
      const { todo } = await onePersonal(userId, a.item);
      if (!todo) throw new AppError('NOT_FOUND', 'That is a routine step, not a to-do. Change it on the **Home** page.', 409);
      return PersonalService.update(userId, todo.id, { dueAt: a.dueAt });
    },
    describe: (a, tz) => `Move "${a.item}" to ${formatDateTime(a.dueAt, tz)}`,
    render: (t: PersonalItem, _a, tz) => `Updated:\n\n${todoLine(t, tz)}`,
  },
  {
    ...base,
    name: 'personal.complete',
    access: 'write',
    description: 'Mark a personal to-do, a routine or one of its steps as done.',
    parameters: object({ item: text('What was done') }, ['item']),
    inputSchema: z.object({ item: z.string().min(1) }),
    matches: async (userId, a) => (await findPersonal(userId, a.item)).length === 1,
    execute: async (userId, a) => (await onePersonal(userId, a.item)).complete(),
    describe: (a) => `Mark "${a.item}" as done`,
    render: (message: string) => message,
  },
  {
    ...base,
    name: 'personal.delete',
    access: 'write',
    requiresApproval: true,
    description: 'Delete a personal to-do.',
    parameters: object({ item: text('The to-do') }, ['item']),
    inputSchema: z.object({ item: z.string().min(1) }),
    execute: async (userId, a) => {
      const { todo } = await onePersonal(userId, a.item);
      if (!todo) throw new AppError('NOT_FOUND', 'That is a routine step, not a to-do. Change it on the **Home** page.', 409);
      return PersonalService.remove(userId, todo.id);
    },
    describe: (a) => `Delete the personal to-do matching "${a.item}"`,
    render: (t: PersonalItem) => `Deleted **${t.title}**.`,
  },
  {
    ...base,
    name: 'personal.event.add',
    access: 'write',
    description: 'Add a personal event or appointment.',
    parameters: object({ title: text('Event') }, ['title']),
    inputSchema: z.object({ title: z.string().trim().min(1).max(300), startAt: z.string().datetime(), endAt: z.string().datetime().optional() }),
    fromModel: (a, ctx) => {
      const { date, hasTime } = parseNaturalDate(ctx.message, ctx, 'start');
      return date && hasTime ? { title: a.title, startAt: date.toISOString() } : { clarify: 'What day and time is it?' };
    },
    execute: (userId, a) => PersonalService.create(userId, { kind: 'EVENT', title: a.title, startAt: a.startAt, endAt: a.endAt }),
    describe: (a, tz) => `Add "${a.title}" to your personal calendar, ${formatDateTime(a.startAt, tz)}`,
    render: (e: PersonalItem, _a, tz) => `Added to your personal calendar: **${e.title}**, ${formatDateTime(e.startAt!, tz)}.`,
  },
  {
    ...base,
    name: 'routines.create',
    access: 'write',
    description: 'Create a daily or weekly routine with steps.',
    parameters: object({ name: text('Routine name'), steps: { type: 'array', items: { type: 'string' }, description: 'Steps in order' } }, ['name', 'steps']),
    inputSchema: z.object({
      name: z.string().trim().min(1).max(80),
      time: z.string().default('09:00'),
      days: z.string().default('*'),
      steps: z.array(z.union([z.string(), z.object({ title: z.string() }).passthrough()])).min(1).max(30),
    }),
    fromModel: (a, ctx) => {
      const when = parseNaturalDate(ctx.message, ctx, 'start');
      if (!when.cron && !when.hasTime) return { clarify: 'What time should that routine start?' };
      const [minute, hour, , , days] = (when.cron ?? '0 9 * * *').split(' ');
      return { name: a.name, steps: a.steps, days, time: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` };
    },
    execute: (userId, a) =>
      RoutinesService.create(userId, { ...a, steps: a.steps.map((s: any) => (typeof s === 'string' ? { title: s } : { title: s.title })) }),
    describe: (a) => `Create "${a.name}" at ${clockLabel(a.time)} ${daysLabel(a.days)}`,
    render: (r) =>
      `**${r.name}** is set for ${clockLabel(r.time)} ${daysLabel(r.days)}:\n\n${bullets(r.steps.map((s: any) => s.title))}\n\nI'll tell you when it is time. Change it on the **Home** page.`,
  },
  {
    ...base,
    name: 'routines.list',
    access: 'read',
    description: "List the user's routines.",
    parameters: object(),
    inputSchema: z.object({}),
    execute: (userId) => RoutinesService.forDate(userId),
    render: (routines: RoutineView[]) =>
      routines.length
        ? `Your routines:\n\n${routines.map((r) => `- **${r.name}**, ${clockLabel(r.time)} ${daysLabel(r.days)}${r.finished ? ' (done today)' : ''}: ${r.steps.map((s) => s.title).join(', ')}`).join('\n')}`
        : 'You have no routines yet. Try "create a morning routine at 7am with make bed, exercise and breakfast".',
  },
  {
    ...base,
    name: 'routines.show',
    access: 'read',
    description: 'Show the steps of one routine.',
    parameters: object({ routine: text('Routine name') }, ['routine']),
    inputSchema: z.object({ routine: z.string().min(1) }),
    execute: (userId, a) => RoutinesService.match(userId, a.routine),
    render: (r: RoutineView) =>
      r.finished ? `You have finished your ${r.name.toLowerCase()} today.` : `**${r.name}**, about ${r.minutes} minutes:\n\n${routineLines(r)}\n\nSay "I did ${r.steps.find((s) => !s.done)!.title.toLowerCase()}" to tick a step off.`,
  },
  {
    ...base,
    name: 'routines.add_steps',
    access: 'write',
    description: 'Add steps to a routine.',
    parameters: object({ routine: text('Routine name'), steps: { type: 'array', items: { type: 'string' } } }, ['routine', 'steps']),
    inputSchema: z.object({ routine: z.string().min(1), steps: items }),
    execute: (userId, a) => RoutinesService.addSteps(userId, a.routine, a.steps),
    describe: (a) => `Add ${a.steps.join(', ')} to your ${a.routine} routine`,
    render: (r) => `Your ${r.name.toLowerCase()} is now:\n\n${bullets(r.steps.map((s: any) => s.title))}`,
  },
  {
    ...base,
    name: 'routines.set_time',
    access: 'write',
    description: 'Change the time of a routine.',
    parameters: object({ routine: text('Routine name') }, ['routine']),
    inputSchema: z.object({ routine: z.string().min(1), time: z.string() }),
    execute: (userId, a) => RoutinesService.setTime(userId, a.routine, a.time),
    describe: (a) => `Move your ${a.routine} routine to ${clockLabel(a.time)}`,
    render: (r) => `**${r.name}** is now at ${clockLabel(r.time)} ${daysLabel(r.days)}.`,
  },
  {
    ...base,
    name: 'routines.delete',
    access: 'write',
    requiresApproval: true,
    description: 'Delete a routine.',
    parameters: object({ routine: text('Routine name') }, ['routine']),
    inputSchema: z.object({ routine: z.string().min(1) }),
    execute: async (userId, a) => RoutinesService.remove(userId, (await RoutinesService.match(userId, a.routine)).id),
    describe: (a) => `Delete your ${a.routine} routine and its history`,
    render: (r) => `Deleted **${r.name}**.`,
  },
  {
    ...base,
    name: 'reminders.cancel',
    category: 'reminders',
    access: 'write',
    description: 'Cancel a reminder or timer.',
    parameters: object({ reminder: text('What the reminder is about') }, ['reminder']),
    inputSchema: z.object({ reminder: z.string().min(1) }),
    execute: (userId, a) => SchedulerService.cancelReminder(userId, a.reminder),
    describe: (a) => `Cancel the reminder "${a.reminder}"`,
    render: (job) => `Cancelled: **${job.name}**.`,
  },
  {
    ...base,
    name: 'web.weather',
    category: 'web',
    access: 'read',
    description: 'Get the weather forecast.',
    parameters: object({ place: text('Town, if the user named one') }),
    inputSchema: z.object({ dayOffset: z.number().int().min(0).max(6).default(0), place: z.string().max(60).optional() }),
    execute: (userId, a) => WebService.weather(userId, a.dayOffset, a.place),
    render: (w: Awaited<ReturnType<typeof WebService.weather>>, a) =>
      `${w.now ? `It is ${w.now.temperature}°C and ${w.now.sky} in ${w.place}. ` : ''}${a.dayOffset ? `Tomorrow in ${w.place}` : 'Today'}: ${w.sky}, ${w.low} to ${w.high}°C, ${w.rain}% chance of rain.`,
  },
];
