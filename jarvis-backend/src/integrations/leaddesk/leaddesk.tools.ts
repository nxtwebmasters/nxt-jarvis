import { z } from 'zod';
import { addDays, formatDateTime, localDateString } from '../../common/timezone';
import { taskDraft, extractPriority } from '../../modules/assistant/intent';
import { parseNaturalDate } from '../../common/natural-date';
import { JarvisTool } from '../../modules/tools/tool.types';
import { UsersService } from '../../modules/users/users.service';
import { LeadDeskService } from './leaddesk.service';
import { createLeadDeskFollowUpSchema, createLeadDeskTaskSchema } from './leaddesk.schemas';
import { changeTask, selectTasks } from './leaddesk.tasks';
import { LeadDeskFollowUp, LeadDeskTask } from './leaddesk.types';

const text = (description: string) => ({ type: 'string', description });
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });

function dueLabel(dueAt: string | null | undefined, timezone: string): string {
  if (!dueAt) return '';
  const due = new Date(dueAt);
  const now = new Date();
  const today = localDateString(now, timezone);
  const day = localDateString(due, timezone);
  const label = day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : formatDateTime(due, timezone);
  return due < now ? `**overdue** (${formatDateTime(due, timezone)})` : `due ${label}`;
}

export function taskLine(task: LeadDeskTask, timezone: string): string {
  const details = [task.priority.toLowerCase(), task.status === 'IN_PROGRESS' ? 'in progress' : '', dueLabel(task.dueAt, timezone)];
  return `- **${task.title}** (${details.filter(Boolean).join(', ')})`;
}

const listSchema = z.object({
  filter: z.enum(['open', 'overdue', 'today', 'completed']).catch('open'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional().catch(undefined),
  query: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(50).default(15),
});
const changeSchema = z
  .object({
    task: z.string().min(1),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
    dueAt: z.string().datetime().optional(),
  })
  .refine((c) => c.priority || c.dueAt, 'Say what should change.');

export const leadDeskTools: JarvisTool[] = [
  {
    name: 'leaddesk.tasks.list',
    category: 'leaddesk',
    access: 'read',
    requiresApproval: false,
    description: "List the user's real tasks from LeadDesk.",
    parameters: object({ filter: { type: 'string', enum: ['open', 'overdue', 'today', 'completed'], description: 'Which tasks' } }),
    inputSchema: listSchema,
    fromModel: (args) => ({ filter: args.filter }),
    execute: async (userId, args) => {
      const [tasks, { timezone }] = await Promise.all([LeadDeskService.listTasks(userId), UsersService.getSettings(userId)]);
      const matching = selectTasks(tasks, args, timezone);
      return { total: matching.length, tasks: matching.slice(0, args.limit) };
    },
    render: ({ total, tasks }, args, timezone) => {
      const kind = { open: 'open', overdue: 'overdue', today: 'due or overdue today', completed: 'completed' }[args.filter as string];
      const about = `${args.priority ? ` ${String(args.priority).toLowerCase()}-priority` : ''}`;
      const query = args.query ? ` matching "${args.query}"` : '';
      if (!total) return `You have no${about} tasks${query} ${args.filter === 'today' ? 'due today' : `that are ${kind}`} in LeadDesk.`;
      const heading =
        args.limit === 5 && total > 1
          ? 'Here is what to work on first, by priority and deadline:'
          : `You have ${total}${about} ${total === 1 ? 'task' : 'tasks'}${query} (${kind}) in LeadDesk:`;
      const more = total > tasks.length ? `\n\nShowing ${tasks.length} of ${total}.` : '';
      return `${heading}\n\n${tasks.map((t: LeadDeskTask) => taskLine(t, timezone)).join('\n')}${more}`;
    },
  },
  {
    name: 'leaddesk.tasks.create',
    category: 'leaddesk',
    access: 'write',
    requiresApproval: false,
    description: 'Create a task in LeadDesk.',
    parameters: object({ title: text('Short task title') }, ['title']),
    inputSchema: createLeadDeskTaskSchema,
    fromModel: (args, ctx) => {
      const title = String(args.title ?? '').trim();
      if (!title) return { clarify: 'What should the task be called?' };
      const { priority, dueAt } = taskDraft(ctx.message, ctx);
      return { title, priority, ...(dueAt ? { dueAt } : {}) };
    },
    execute: (userId, args) => LeadDeskService.createTask(userId, args),
    describe: (args, tz) =>
      `Create the LeadDesk task "${args.title}" (${args.priority.toLowerCase()} priority${args.dueAt ? `, due ${formatDateTime(args.dueAt, tz)}` : ''})`,
    render: (task: LeadDeskTask, _args, tz) => `Created in LeadDesk:\n\n${taskLine(task, tz)}`,
  },
  {
    name: 'leaddesk.tasks.complete',
    category: 'leaddesk',
    access: 'write',
    requiresApproval: false,
    description: 'Mark one of the user\'s tasks as done.',
    parameters: object({ task: text('Title of the task') }, ['task']),
    inputSchema: z.object({ task: z.string().min(1) }),
    execute: (userId, args) => changeTask(userId, args.task, { status: 'COMPLETED' }),
    describe: (args) => `Mark the task matching "${args.task}" as completed`,
    render: (task: LeadDeskTask) => `Marked **${task.title}** as completed in LeadDesk.`,
  },
  {
    name: 'leaddesk.tasks.change',
    category: 'leaddesk',
    access: 'write',
    requiresApproval: false,
    description: 'Change the priority or due date of an existing task.',
    parameters: object({ task: text('Title of the task') }, ['task']),
    inputSchema: changeSchema,
    fromModel: (args, ctx) => {
      const { priority } = extractPriority(ctx.message);
      const { date } = parseNaturalDate(ctx.message, ctx, 'end');
      if (!priority && !date) return { clarify: 'What should I change it to: a new priority, or a new due date?' };
      return { task: args.task, ...(priority ? { priority } : {}), ...(date ? { dueAt: date.toISOString() } : {}) };
    },
    execute: (userId, { task, ...patch }) => changeTask(userId, task, patch),
    describe: (args, tz) =>
      `Change the task matching "${args.task}": ${[args.priority && `${args.priority.toLowerCase()} priority`, args.dueAt && `due ${formatDateTime(args.dueAt, tz)}`].filter(Boolean).join(', ')}`,
    render: (task: LeadDeskTask, _args, tz) => `Updated in LeadDesk:\n\n${taskLine(task, tz)}`,
  },
  {
    name: 'leaddesk.followups.list',
    category: 'leaddesk',
    access: 'read',
    requiresApproval: false,
    description: 'List open follow-ups with people from LeadDesk.',
    parameters: object({}),
    inputSchema: z.object({}),
    execute: async (userId) =>
      (await LeadDeskService.listFollowUps(userId)).filter((f) => f.status === 'OPEN' || f.status === 'WAITING'),
    render: (followUps: LeadDeskFollowUp[], _args, tz) =>
      followUps.length
        ? `You have ${followUps.length} open follow-up${followUps.length === 1 ? '' : 's'}:\n\n${followUps
            .slice(0, 15)
            .map((f) => `- **${f.contactName}**: ${f.subject} (${formatDateTime(f.nextFollowUpAt, tz)})`)
            .join('\n')}`
        : 'You have no open follow-ups in LeadDesk.',
  },
  {
    name: 'leaddesk.followups.create',
    category: 'leaddesk',
    access: 'write',
    requiresApproval: false,
    description: 'Create a follow-up with a person in LeadDesk.',
    parameters: object({ contactName: text('Who to follow up with'), subject: text('What it is about') }, ['contactName', 'subject']),
    inputSchema: createLeadDeskFollowUpSchema,
    fromModel: (args, ctx) => {
      const { date } = parseNaturalDate(ctx.message, ctx, 'start');
      if (!date) return { clarify: 'When should the follow-up happen?' };
      return { contactName: args.contactName, subject: args.subject, nextFollowUpAt: date.toISOString() };
    },
    execute: (userId, args) => LeadDeskService.createFollowUp(userId, args),
    describe: (args, tz) => `Create a follow-up with ${args.contactName}: "${args.subject}", ${formatDateTime(args.nextFollowUpAt, tz)}`,
    render: (f: LeadDeskFollowUp, _args, tz) =>
      `Follow-up created in LeadDesk: **${f.contactName}**, ${f.subject} (${formatDateTime(f.nextFollowUpAt, tz)}).`,
  },
];
