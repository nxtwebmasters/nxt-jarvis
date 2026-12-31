import { DateContext, parseDay, parseNaturalDate } from '../../common/natural-date';
import { detectPersonalIntent } from './personal.intent';

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type Intent =
  /** With onlyIfMatch, the phrase is ordinary conversation unless there is something to act on. */
  | { kind: 'tool'; tool: string; args: Record<string, unknown>; onlyIfMatch?: boolean }
  /** The request is clear but incomplete; the user's next message is appended to it. */
  | { kind: 'clarify'; question: string }
  /** A fixed answer, for questions where the model tends to claim abilities it does not have. */
  | { kind: 'reply'; text: string };

const tool = (name: string, args: Record<string, unknown> = {}): Intent => ({ kind: 'tool', tool: name, args });
const clarify = (question: string): Intent => ({ kind: 'clarify', question });

const reply = (text: string): Intent => ({ kind: 'reply', text });

const CAPABILITIES = `I'm Jarvis, your personal assistant. I run on this computer. I can:

- **Plan your day**: work, home or both, around your calendar
- Run your **daily routines** and keep your **shopping** and other lists
- Keep personal to-dos, and your **LeadDesk tasks** and follow-ups for work
- Set **reminders** and timers, and give morning briefings and evening reviews
- **Remember** facts and preferences you tell me
- Answer questions, write drafts and summarise text you paste in

If you turn on internet lookups in Settings, I can also check facts and the weather. I cannot send messages or control other apps and devices.

Try "Good morning", "Add milk to my shopping list" or "Plan my evening".`;

/** Requests Jarvis cannot carry out, answered honestly along with what it can do instead. */
const UNSUPPORTED: Array<[RegExp, string]> = [
  [
    /^(?:send|forward|reply to)\b.*\b(?:e-?mails?|mail|messages?|texts?|sms|whatsapp)\b|^(?:e-?mail|whatsapp|text|message)\s+(?:my|the|him|her|them|[a-z]+)\b(?=.*\b(?:that|to say|saying|about|and tell)\b)/i,
    'I cannot send emails or messages, so nothing was sent. I can write it for you to copy: say "write an email to…". I can also remind you to send it.',
  ],
  [
    /^(?:check|read|see|show|open|summari[sz]e|get|do i have)\b.*\b(?:my|new|unread|latest|any)\s+(?:\w+\s+)?(?:e-?mails?|inbox)\b/i,
    'I have no access to your email. Paste a message here and I can summarise it or draft a reply.',
  ],
  [
    /\b(?:latest|today's|current|breaking)\s+(?:news|headlines|stock|exchange)\b|\b(?:live|cricket|football)\s+scores?\b/i,
    'I cannot follow live news, prices or scores. With internet lookups on, I can check facts and the weather.',
  ],
  [
    /^(?:call|phone|ring|dial)\s+(?!me\b|it\b|this\b|a\b|an\b|the\s+(?:api|function|method)\b)[a-z]+(?:\s+[a-z]+)?$/i,
    'I cannot make phone calls. I can remind you: say "remind me to call…" with a time.',
  ],
  [
    /^(?:order|purchase|pay)\s|^book\s+(?:me\s+)?(?:an?\s+)?(?:flight|hotel|taxi|cab|uber|table|ticket|room)s?\b/i,
    'I cannot buy, book or pay for things. I can add it to your tasks or remind you about it.',
  ],
  [
    /^(?:turn|switch)\s+(?:on|off)\b|^(?:dim|lock|unlock)\s+(?:my|the)\b|^set\s+(?:my|the)\s+(?:thermostat|ac|air ?con\w*|lights?)\b/i,
    'I am not connected to any lights, switches or other smart devices yet, so nothing changed.',
  ],
  [
    /^play\s+(?:some\s+|a\s+)?(?:music|song|video|playlist|movie)|^(?:open|launch|start|close)\s+(?:my\s+|the\s+)?(?:browser|chrome|edge|firefox|spotify|youtube|whatsapp|outlook|teams|slack|excel|word|vs ?code|notepad)\b|^(?:shut ?down|restart|lock)\s+(?:my\s+|the\s+)?(?:computer|pc|laptop)\b/i,
    'I cannot control apps or this computer.',
  ],
];

const ASKING = /^(?:what|which|show|list|summari[sz]e|give|tell|do i|did i|am i|any|how|get|display|check|read|view|my|when|is there|are there)\b/i;
const LEADDESK = /\s*\b(?:in|on|to|from|into|inside)\s+(?:my\s+)?lead\s?desk\b/gi;

export function normaliseRequest(message: string): string {
  return message
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    // Speech recognition writes "3 p.m."
    .replace(/\b([ap])\.\s?m\b\.?/gi, '$1m')
    .replace(/\s+/g, ' ')
    .trim()
    // Speech recognition also hears "Hey" as "And", "Hay" or "A".
    .replace(/^(?:(?:hey|hi|hello|ok|okay|and|hay|a|the|they|yeah)[, ]+)?jarvis\b[\s,.:!-]*/i, '')
    .replace(/[\s,]+jarvis[.!]*$/i, '')
    .replace(/^(?:please\s+|can you\s+|could you\s+|would you\s+|will you\s+|i want you to\s+|i'd like you to\s+)+/i, '')
    .replace(/[\s,]*(?:please|thanks|thank you)?[.!\s]*$/i, '')
    .trim();
}

export function extractPriority(text: string): { priority?: Priority; rest: string } {
  const pattern =
    /\b(?:with\s+(?:an?\s+)?)?(?:(low|medium|normal|high|urgent|critical|top)[ -]+priority|priority\s*(?:of|is|:|=)?\s*(low|medium|normal|high|urgent|critical)|(?:an?\s+)?(urgent)(?=\s*$))\b/i;
  const m = text.match(pattern);
  if (!m) return { rest: text };
  const word = (m[1] ?? m[2] ?? m[3]).toLowerCase();
  const priority: Priority =
    word === 'low' ? 'LOW' : word === 'high' || word === 'top' ? 'HIGH' : word === 'urgent' || word === 'critical' ? 'URGENT' : 'MEDIUM';
  return { priority, rest: text.replace(m[0], ' ') };
}

function tidyTitle(raw: string): string {
  const title = raw
    .replace(LEADDESK, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;"'-]+/, '')
    .replace(/^(?:(?:called|named|titled|saying|that says|which says|to|for|about|that)\b[\s:]*)+/i, '')
    .replace(/^["']+|[\s,:;"'.-]+$/g, '')
    .replace(/\s+(?:with|and|by|on|at|for|due)$/i, '')
    .trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function taskDraft(text: string, ctx: DateContext): { title: string; priority: Priority; dueAt?: string } {
  const { priority, rest } = extractPriority(text);
  const when = parseNaturalDate(rest, ctx, 'end');
  return {
    title: tidyTitle(when.rest),
    priority: priority ?? 'MEDIUM',
    ...(when.date ? { dueAt: when.date.toISOString() } : {}),
  };
}

export function reminderFrom(text: string, ctx: DateContext): Intent {
  const when = parseNaturalDate(text, ctx, 'start');
  const subject = tidyTitle(when.rest.replace(/^(?:me\s+)?(?:to|about|that|of|for)\b\s*/i, ''));
  if (!subject) return clarify('What should I remind you about?');
  if (when.cron) return tool('reminders.create', { text: subject, cron: when.cron });
  if (!when.date) return clarify('When should I remind you?');
  if (when.date <= ctx.now) return clarify('That time has already passed. When should I remind you?');
  return tool('reminders.create', { text: subject, at: when.date.toISOString() });
}

export function eventFrom(text: string, ctx: DateContext): Intent {
  let minutes = 60;
  const withoutLength = text.replace(
    /\bfor\s+(?:(\d+)\s*(?:minutes?|mins?)|(\d+(?:\.\d+)?|an?|half an)\s*(?:hours?|hrs?))\b/i,
    (_m, mins, hours) => {
      minutes = mins ? Number(mins) : /half/i.test(hours) ? 30 : /^an?$/i.test(hours) ? 60 : Math.round(Number(hours) * 60);
      return ' ';
    }
  );
  const when = parseNaturalDate(withoutLength, ctx, 'start');
  if (!when.date || !when.hasTime) return clarify('What day and time should I book it for?');
  const title = tidyTitle(when.rest) || 'Meeting';
  return tool('calendar.create', {
    title,
    startAt: when.date.toISOString(),
    endAt: new Date(when.date.getTime() + minutes * 60_000).toISOString(),
  });
}

function taskFilter(text: string): Record<string, unknown> {
  const filter = /\boverdue|late\b/i.test(text)
    ? 'overdue'
    : /\b(?:completed|finished|done)\b/i.test(text)
      ? 'completed'
      : /\btoday|due today\b/i.test(text)
        ? 'today'
        : 'open';
  const { priority } = extractPriority(text);
  const about = text.match(/\btasks?\s+(?:about|related to|regarding|for|mentioning)\s+(?!today|tomorrow|me\b|this|the week)(.+?)\??$/i);
  return { filter, ...(priority ? { priority } : {}), ...(about ? { query: about[1] } : {}) };
}

/**
 * Recognises clear commands without the language model, so everyday requests are fast and exact.
 * Returns null when the request needs the model.
 */
export function detectIntent(message: string, ctx: DateContext): Intent | null {
  const text = normaliseRequest(message);
  const isQuestion = /\?\s*$/.test(message);
  let m: RegExpMatchArray | null;

  const personal = detectPersonalIntent(text, ctx);
  if (personal) return personal;

  // Reminders
  if (/\breminders\b/i.test(text) && ASKING.test(text)) return tool('reminders.list');
  if ((m = text.match(/^(?:set|create|add|make)\s+(?:me\s+)?(?:an?\s+)?(?:new\s+)?reminder\b(.*)$/i))) return reminderFrom(m[1], ctx);
  if ((m = text.match(/^remind me\b(.*)$/i))) return reminderFrom(m[1], ctx);
  if ((m = text.match(/^(?:remember|don't forget|do not forget)\s+to\s+(.+)$/i))) return reminderFrom(m[1], ctx);

  // Memory
  if ((m = text.match(/^(?:what do you (?:know|remember) about|do you remember|recall|search (?:my )?memor(?:y|ies) for|what did i tell you about)\s+(.+?)\??$/i)))
    return tool('memory.search', { query: m[1] });
  if (!isQuestion && (m = text.match(/^(?:remember|note|keep in mind|make a note)(?:\s+that)?[\s:,]+(.+)$/i)))
    return tool('memory.save', { content: m[1].charAt(0).toUpperCase() + m[1].slice(1) });
  if ((m = text.match(/^(?:what did (?:i|we) (?:discuss|talk about|decide|say)|find (?:the|our|my) (?:decision|conversation|discussion|chat))\s*(?:we made\s*|i had\s*|we had\s*)?(?:about|with|regarding|on|for)?\s*(.+?)\??$/i)))
    return tool('conversations.search', { query: m[1] });

  // Planning and reviews
  if (/\b(?:plan|organi[sz]e|schedule|arrange) (?:out )?(?:my|the) (?:day|today|tomorrow|work ?day|week ?day)\b/i.test(text) || /^plan (?:for )?(?:today|tomorrow)\b/i.test(text)) {
    const date = parseDay(text, ctx);
    return tool('planner.propose', date ? { date } : {});
  }
  if (/\b(?:morning |daily )?briefing\b|\bbrief me\b|\bhow(?:'s| is| does) my day\b|\bwhat(?:'s| is) my day\b/i.test(text)) return tool('planner.briefing');
  if (/\b(?:evening|daily|end[- ]of[- ]day) review\b|\breview my day\b|\bwhat did i (?:complete|finish|get done|do) today\b/i.test(text)) return tool('planner.evening_review');
  if (/\bweekly (?:report|review|summary)\b|\bsummari[sz]e my week\b/i.test(text)) return tool('planner.weekly_review');

  // Follow-ups
  if ((m = text.match(/^(?:create|add|set|make|log)\s+(?:an?\s+)?(?:new\s+)?follow[- ]?up\b(.*)$/i))) {
    const when = parseNaturalDate(m[1].replace(LEADDESK, ' '), ctx, 'start');
    const who = when.rest.match(/^(?:with|for|to)\s+(.+?)(?:\s+(?:about|regarding|on|re)\s+(.+))?$/i);
    if (!who) return clarify('Who is the follow-up with, and what is it about?');
    if (!when.date) return clarify('When should the follow-up happen?');
    return tool('leaddesk.followups.create', {
      contactName: who[1],
      subject: tidyTitle(who[2] ?? `Follow up with ${who[1]}`),
      nextFollowUpAt: when.date.toISOString(),
    });
  }
  if (/\bfollow[- ]?ups\b/i.test(text) && ASKING.test(text)) return tool('leaddesk.followups.list');

  // Tasks: changes
  if ((m = text.match(/^(?:mark|set)\s+(?:the\s+|my\s+)?(?:task\s+)?(.+?)(?:\s+task)?\s+(?:as\s+|to\s+)?(?:done|completed?|finished)$/i)))
    return tool('leaddesk.tasks.complete', { task: tidyTitle(m[1]) });
  if ((m = text.match(/^(?:complete|finish|close)\s+(?:the\s+|my\s+)?(?:task\s+(.+)|(.+)\s+task)$/i)))
    return tool('leaddesk.tasks.complete', { task: tidyTitle(m[1] ?? m[2]) });
  if ((m = text.match(/^(?:change|set|update|raise|lower)\s+(?:the\s+)?priority\s+(?:of|for|on)\s+(?:the\s+)?(.+?)(?:\s+task)?\s+to\s+(low|medium|high|urgent)$/i)))
    return tool('leaddesk.tasks.change', { task: tidyTitle(m[1]), priority: m[2].toUpperCase() });
  if ((m = text.match(/^(?:move|reschedule|postpone|push|delay)\s+(?:the\s+|my\s+)?(?:task\s+)?(.+?)(?:\s+task)?\s+(?:to|until|till)\s+(.+)$/i))) {
    const when = parseNaturalDate(m[2], ctx, 'end');
    if (when.date) return tool('leaddesk.tasks.change', { task: tidyTitle(m[1]), dueAt: when.date.toISOString() });
  }

  // Tasks: creation
  const created =
    text.match(/^(?:create|add|make|log|new|open)\b((?:\s+(?:an?|new|me|low|medium|high|urgent|critical|top|normal|personal|home|household|work|lead\s?desk)\b|[ -]priority\b)*)\s+(?:task|to-?do)\b(?!s|\s*list)(.*)$/i) ??
    text.match(/^(?:add|put)\s+()(.+?)\s+(?:to|on)\s+my\s+(?:personal\s+|home\s+|work\s+)?(?:tasks?|to-?dos?)(?:\s+list)?((?:\s.*)?)$/i);
  if (created) {
    const { priority } = extractPriority(created[1] ?? '');
    const draft = taskDraft(`${priority ? `${priority} priority ` : ''}${created[2] ?? ''}${created[3] ?? ''}`, ctx);
    return draft.title ? tool('leaddesk.tasks.create', { ...draft }) : clarify('What should the task be called?');
  }

  // Calendar
  if ((m = text.match(/^(?:schedule|book|create|add|set up)\s+(?:an?\s+)?(?:new\s+)?((?:meeting|event|appointment|call)\b.*)$/i))) return eventFrom(m[1].replace(/^event\b/i, ''), ctx);
  // "I have a dentist appointment tomorrow at 4pm", "schedule dinner with Sara on Friday at 8"
  if (!isQuestion && (m = text.match(/^(?:schedule|add|i(?:'ve| have)(?: got)?)\s+(?:an?\s+)?(.{3,120})$/i))) {
    const when = parseNaturalDate(m[1], ctx, 'start');
    if (when.date && when.hasTime && when.date > ctx.now) return eventFrom(m[1], ctx);
  }
  if (/\b(?:meetings|calendar|events|agenda|appointments|schedule)\b/i.test(text) && ASKING.test(text) && /\b(?:my|i|today|tomorrow|have|today's|tomorrow's)\b/i.test(text)) {
    const date = parseDay(text, ctx);
    return tool('calendar.list', date ? { date } : {});
  }

  // Tasks: questions
  if (/\bwhat should i (?:prioriti[sz]e|work on|focus on|do (?:first|next|now|today))\b|\bwhat(?:'s| is) (?:my )?(?:top|next|most important)\b.*\b(?:priority|task|priorities)\b/i.test(text))
    return tool('leaddesk.tasks.list', { filter: 'open', limit: 5 });
  if (
    ASKING.test(text) &&
    (/\b(?:tasks|to-?dos|to-?do list)\b/i.test(text) || /\b(?:pending|outstanding|overdue)\b(?: \w+)?(?: work| items?)?$/i.test(text.replace(/\?$/, ''))) &&
    /\b(?:my|i|me|outstanding|pending|overdue|open|lead\s?desk|today)\b/i.test(text)
  )
    return tool('leaddesk.tasks.list', taskFilter(text));

  if (/\bwho are you\b|\bwhat (?:can|do) you do\b|\bwhat are you (?:able|capable)\b|^(?:help|introduce yourself)$/i.test(text) && text.length < 80) return reply(CAPABILITIES);
  const unsupported = UNSUPPORTED.find(([pattern]) => pattern.test(text));
  if (unsupported) return reply(unsupported[1]);

  return null;
}

/** Whether the model should be offered tools for a message the rules did not recognise. */
export function mightNeedTool(message: string): boolean {
  return /\b(?:tasks?|to-?dos?|remind|reminders?|remember|memory|routines?|(?:my|our|the)\s+(?:\w+\s+)?lists?|shopping|chores?|timers?|meetings?|calendar|appointments?|follow[- ]?ups?|lead\s?desk|deadlines?|overdue|my (?:day|week|schedule|agenda|priorities|work)|book|schedule)\b/i.test(message);
}
