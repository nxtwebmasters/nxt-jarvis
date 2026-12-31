import { z } from 'zod';
import { formatDateTime, formatTime } from '../../common/timezone';
import { parseDay } from '../../common/natural-date';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { createLeadDeskCalendarEventSchema } from '../../integrations/leaddesk/leaddesk.schemas';
import { taskLine } from '../../integrations/leaddesk/leaddesk.tools';
import { LeadDeskCalendarEvent, LeadDeskFollowUp, LeadDeskTask } from '../../integrations/leaddesk/leaddesk.types';
import { eventFrom, reminderFrom } from '../assistant/intent';
import { ConversationsService } from '../conversations/conversations.service';
import { MemoryService } from '../memory/memory.service';
import { PlannerService, ScheduleBlock } from '../planner/planner.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { JarvisTool, ToolContext } from './tool.types';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: 'object', properties, required });
const query = object({ query: { type: 'string', description: 'What to look for' } }, ['query']);
const dayFromMessage = (_args: unknown, ctx: ToolContext) => {
  const date = parseDay(ctx.message, ctx);
  return date ? { date } : {};
};
const dayLabel = (date: string) => formatDateTime(`${date}T12:00:00Z`, 'UTC').replace(/,? \d+:.*$/, '');
const eventLine = (e: LeadDeskCalendarEvent, tz: string) =>
  `- ${e.allDay ? 'All day' : `${formatTime(e.startAt, tz)}${e.endAt ? `–${formatTime(e.endAt, tz)}` : ''}`}: **${e.title}**`;

/** "What do you know about me?" asks for everything, not for memories that mention "me". */
const ABOUT_USER = /^(?:me|myself|my preferences)$/i;

/** Reuses the command parser so model-chosen reminders and events get real dates too. */
function viaIntent(build: (text: string, ctx: ToolContext) => ReturnType<typeof reminderFrom>, textArg: string, resultArg: string) {
  return (args: Record<string, unknown>, ctx: ToolContext) => {
    const intent = build(ctx.message, ctx);
    if (intent.kind !== 'tool') return { clarify: intent.kind === 'clarify' ? intent.question : intent.text };
    return { ...intent.args, ...(args[textArg] ? { [resultArg]: String(args[textArg]) } : {}) };
  };
}

export const assistantTools: JarvisTool[] = [
  {
    name: 'planner.propose',
    category: 'planner',
    access: 'read',
    requiresApproval: false,
    description: "Propose a schedule for the user's day from their real tasks and meetings.",
    parameters: object(),
    inputSchema: z.object({ date: day }),
    fromModel: dayFromMessage,
    execute: (userId, args) => PlannerService.proposeDailySchedule(userId, args.date),
    render: (p: { approvalId: string | null; date: string; blocks: ScheduleBlock[]; reason?: string }, _args, tz) =>
      p.approvalId
        ? `Here is a plan for ${dayLabel(p.date)}, based on your LeadDesk tasks and calendar:\n\n${p.blocks
            .map((b) => `- ${formatTime(b.startAt, tz)}–${formatTime(b.endAt, tz)}: **${b.title}** (${b.priority.toLowerCase()})`)
            .join('\n')}\n\nNothing is on your calendar yet. Approve it to add these blocks, or open **Planner** to adjust them.`
        : `I could not build a plan for ${dayLabel(p.date)}. ${p.reason}`,
  },
  {
    name: 'planner.briefing',
    category: 'planner',
    access: 'read',
    requiresApproval: false,
    description: "Give today's briefing: tasks, meetings and follow-ups.",
    parameters: object(),
    inputSchema: z.object({}),
    execute: (userId) => PlannerService.getMorningBriefing(userId),
    render: (b: Awaited<ReturnType<typeof PlannerService.getMorningBriefing>>, _args, tz) =>
      [
        b.summary,
        b.topPriorities.length && `**Top priorities**\n\n${b.topPriorities.map((t) => taskLine(t, tz)).join('\n')}`,
        b.todaysEvents.length && `**Calendar**\n\n${b.todaysEvents.map((e) => eventLine(e, tz)).join('\n')}`,
        b.openFollowUps.length &&
          `**Follow-ups**\n\n${b.openFollowUps.map((f: LeadDeskFollowUp) => `- **${f.contactName}**: ${f.subject}`).join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
  },
  {
    name: 'planner.evening_review',
    category: 'planner',
    access: 'read',
    requiresApproval: false,
    description: 'Review what the user completed today and what is left.',
    parameters: object(),
    inputSchema: z.object({}),
    execute: (userId) => PlannerService.getEveningReview(userId),
    render: (r: Awaited<ReturnType<typeof PlannerService.getEveningReview>>, _args, tz) => {
      const list = (tasks: LeadDeskTask[]) => tasks.map((t) => taskLine(t, tz)).join('\n');
      return [
        `Today you completed ${r.completedCount} task${r.completedCount === 1 ? '' : 's'}. ${r.unfinishedCount} still open, ${r.overdueCount} overdue.`,
        r.completedToday.length && `**Completed**\n\n${r.completedToday.map((t) => `- ${t.title}`).join('\n')}`,
        r.carryForwardSuggestions.length && `**Next up**\n\n${list(r.carryForwardSuggestions)}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    },
  },
  {
    name: 'planner.weekly_review',
    category: 'planner',
    access: 'read',
    requiresApproval: false,
    description: "Get this week's productivity report from LeadDesk.",
    parameters: object(),
    inputSchema: z.object({}),
    execute: (userId) => PlannerService.getWeeklyReview(userId),
    render: (report) => (report?.digest ?? report)?.markdown ?? 'LeadDesk returned an empty weekly report.',
  },
  {
    name: 'calendar.list',
    category: 'calendar',
    access: 'read',
    requiresApproval: false,
    description: "List the user's meetings and events for a day.",
    parameters: object(),
    inputSchema: z.object({ date: day }),
    fromModel: dayFromMessage,
    execute: (userId, args) => PlannerService.listEvents(userId, args.date),
    render: ({ date, events }: { date: string; events: LeadDeskCalendarEvent[] }, _args, tz) =>
      events.length
        ? `Your calendar for ${dayLabel(date)}:\n\n${events.map((e) => eventLine(e, tz)).join('\n')}`
        : `Your LeadDesk calendar is empty on ${dayLabel(date)}.`,
  },
  {
    name: 'calendar.create',
    category: 'calendar',
    access: 'write',
    requiresApproval: true,
    description: 'Add a meeting or event to the LeadDesk calendar.',
    parameters: object({ title: { type: 'string', description: 'Event title' } }, ['title']),
    inputSchema: createLeadDeskCalendarEventSchema,
    fromModel: viaIntent(eventFrom, 'title', 'title'),
    execute: (userId, args) => LeadDeskService.createCalendarEvent(userId, args),
    describe: (args, tz) => `Add "${args.title}" to your LeadDesk calendar, ${formatDateTime(args.startAt, tz)}–${formatTime(args.endAt, tz)}`,
    render: (e: LeadDeskCalendarEvent, _args, tz) => `Added to your LeadDesk calendar: **${e.title}**, ${formatDateTime(e.startAt, tz)}.`,
  },
  {
    name: 'reminders.create',
    category: 'reminders',
    access: 'write',
    requiresApproval: false,
    description: 'Remind the user about something at a time.',
    parameters: object({ text: { type: 'string', description: 'What to remind them about' } }, ['text']),
    inputSchema: z.object({ text: z.string().min(1).max(300), at: z.string().datetime().optional(), cron: z.string().optional() }),
    fromModel: viaIntent(reminderFrom, 'text', 'text'),
    execute: (userId, args) =>
      SchedulerService.createJob(userId, { jobType: 'REMINDER', name: args.text, runAt: args.at, cronExpr: args.cron }),
    describe: (args, tz) => `Remind you: "${args.text}"${args.at ? `, ${formatDateTime(args.at, tz)}` : ', repeating'}`,
    render: (job, _args, tz) =>
      job.cronExpr
        ? `I'll remind you regularly: **${job.name}**. Next: ${formatDateTime(job.nextRunAt, tz)}.`
        : `I'll remind you: **${job.name}**, ${formatDateTime(job.nextRunAt, tz)}.`,
  },
  {
    name: 'reminders.list',
    category: 'reminders',
    access: 'read',
    requiresApproval: false,
    description: 'List upcoming reminders.',
    parameters: object(),
    inputSchema: z.object({}),
    execute: (userId) => SchedulerService.listReminders(userId),
    render: (jobs: any[], _args, tz) =>
      jobs.length
        ? `Your upcoming reminders:\n\n${jobs.map((j) => `- **${j.name}**: ${formatDateTime(j.nextRunAt, tz)}${j.cronExpr ? ' (repeats)' : ''}`).join('\n')}`
        : 'You have no upcoming reminders.',
  },
  {
    name: 'memory.search',
    category: 'memory',
    access: 'read',
    requiresApproval: false,
    description: 'Search saved facts and preferences about the user.',
    parameters: query,
    inputSchema: z.object({ query: z.string().min(1) }),
    execute: async (userId, args) =>
      ABOUT_USER.test(args.query)
        ? (await MemoryService.list(userId)).slice(0, 15)
        : MemoryService.relevant(userId, args.query, 5),
    render: (memories: Array<{ content: string }>, args) =>
      memories.length
        ? `Here is what I remember:\n\n${memories.map((m) => `- ${m.content}`).join('\n')}`
        : ABOUT_USER.test(args.query)
          ? 'Nothing yet. Tell me something with "Remember that…".'
          : `I have nothing saved about "${args.query}".`,
  },
  {
    name: 'memory.save',
    category: 'memory',
    access: 'write',
    requiresApproval: false,
    description: 'Save a lasting fact or preference about the user.',
    parameters: object({ content: { type: 'string', description: 'The fact, in full' } }, ['content']),
    inputSchema: z.object({
      category: z.enum(['SHORT_TERM', 'LONG_TERM', 'PROJECT', 'OPERATIONAL_REF']).default('LONG_TERM'),
      content: z.string().min(1).max(10_000),
      importance: z.number().min(0).max(1).default(0.8),
    }),
    fromModel: (args) => ({ content: args.content }),
    execute: (userId, args) => MemoryService.create(userId, { ...args, source: 'chat' }),
    describe: (args) => `Remember: "${args.content}"`,
    render: ({ memory, deduplicated }) =>
      deduplicated ? `I already have that saved: "${memory.content}"` : `Saved to memory: "${memory.content}"`,
  },
  {
    name: 'conversations.search',
    category: 'conversations',
    access: 'read',
    requiresApproval: false,
    description: 'Search earlier conversations with the user.',
    parameters: query,
    inputSchema: z.object({ query: z.string().min(1) }),
    execute: async (userId, args) => {
      const [messages, memories] = await Promise.all([
        ConversationsService.searchMessages(userId, args.query),
        MemoryService.relevant(userId, args.query, 3),
      ]);
      return { messages, memories };
    },
    render: ({ messages, memories }, args, tz) => {
      if (!messages.length && !memories.length) return `I found nothing about "${args.query}" in your conversations with me or in memory.`;
      const said = messages.map((m: any) => `- ${formatDateTime(m.createdAt, tz)}, *${m.conversation.title}*: ${m.content.slice(0, 200)}`);
      const saved = memories.map((m: any) => `- ${m.content}`);
      return [
        said.length && `**From our conversations**\n\n${said.join('\n')}`,
        saved.length && `**From memory**\n\n${saved.join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    },
  },
];
