import { DateContext, parseDay, parseNaturalDate } from '../../common/natural-date';
import { addDays, formatDateTime, localDateString } from '../../common/timezone';
import type { Intent } from './intent';

const tool = (name: string, args: Record<string, unknown> = {}, onlyIfMatch = false): Intent => ({
  kind: 'tool',
  tool: name,
  args,
  ...(onlyIfMatch ? { onlyIfMatch } : {}),
});
const clarify = (question: string): Intent => ({ kind: 'clarify', question });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const TASK_LIST = /^(?:(?:personal|home|household|work) )?(?:to-?\s?do|to do|task)s?$/i;
const NOT_A_LIST = /^(?:price|email|mailing|client|customer|playlist|waiting)$/i;

export function splitItems(text: string): string[] {
  return text
    .split(/\s*(?:,|;|&|\band\b|\bthen\b)\s*/i)
    .map((s) => s.replace(/^(?:some|a few|the|to|also|then)\s+/i, '').replace(/^[\s"']+|[\s"'.]+$/g, ''))
    .filter(Boolean)
    .map(capital);
}

function routineFrom(rawName: string, details: string, ctx: DateContext): Intent {
  const name = rawName.replace(/^(?:a|an|my|new|daily)\s+/i, '').replace(/^new\s+/i, '').trim();
  if (!name) return clarify('What should the routine be called?');
  // Dates are read only before the steps, because "evening walk" is a step, not a time.
  const split = details.match(/^(.*?)(?:\s*:\s+|\s*\b(?:with|including|that includes|which includes|steps(?: are)?)\b\s*:?\s*)(.+)$/i);
  const when = parseNaturalDate(split ? split[1] : details, ctx, 'start');
  const steps = splitItems((split ? split[2] : when.rest).replace(/^(?:to|for)\s+/i, ''));
  if (!steps.length) return clarify(`What are the steps in your ${name.toLowerCase()} routine? For example: make bed, exercise and breakfast.`);

  let time = /\b(?:evening|night|bed ?time)\b/i.test(name) ? '21:00' : /\bmorning\b/i.test(name) ? '07:00' : '09:00';
  if (when.hasTime && when.cron) {
    const [minute, hour] = when.cron.split(' ');
    time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  } else if (when.hasTime && when.date) {
    time = clockOf(when.date, ctx.timezone);
  }
  return tool('routines.create', {
    name: `${capital(name)} routine`,
    time,
    days: when.cron?.split(' ')[4] ?? '*',
    steps: steps.slice(0, 30).map((title) => ({ title })),
  });
}

function clockOf(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

function timerSeconds(text: string): number {
  const units: Array<[RegExp, number]> = [
    [/(\d+(?:\.\d+)?|an?|half an)\s*(?:hours?|hrs?)\b/i, 3600],
    [/(\d+(?:\.\d+)?|an?|half a)\s*(?:minutes?|mins?)\b/i, 60],
    [/(\d+)\s*(?:seconds?|secs?)\b/i, 1],
  ];
  return units.reduce((total, [pattern, size]) => {
    const amount = text.match(pattern)?.[1]?.toLowerCase();
    if (!amount) return total;
    return total + (amount.startsWith('half') ? 0.5 : /^an?$/.test(amount) ? 1 : Number(amount)) * size;
  }, 0);
}

/** Home and personal commands. The request has already been normalised. */
export function detectPersonalIntent(request: string, ctx: DateContext): Intent | null {
  const text = request.replace(/[?\s]+$/, '');
  let m: RegExpMatchArray | null;

  if (/^(?:good morning|morning)$/i.test(text)) return tool('planner.briefing');
  if (/^good ?night$/i.test(text)) return tool('planner.evening_review');
  if (/^(?:what(?:'s| is) the time|what time is it)(?: now| right now)?\??$/i.test(text) || /^what(?:'s| is)? (?:the |today's )?(?:date|day)(?: is it)?(?: today)?\??$/i.test(text)) {
    return { kind: 'reply', text: `It is ${formatDateTime(ctx.now, ctx.timezone)}.` };
  }

  // Timers
  if ((m = text.match(/^(?:set|start|put on)\s+(?:me\s+)?(?:an?\s+)?(.*?)\s*timer\b(.*)$/i))) {
    const seconds = timerSeconds(`${m[1]} ${m[2]}`);
    if (seconds < 1 || seconds > 24 * 3600) return clarify('How long should the timer be?');
    const label = m[1].replace(/\b[\d.]+\s*-?\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi, '').trim();
    const length = seconds % 3600 === 0 ? `${seconds / 3600} hour` : seconds % 60 === 0 ? `${seconds / 60} minute` : `${seconds} second`;
    return tool('reminders.create', {
      text: `Your ${label ? `${label} ` : ''}${length} timer is finished`,
      at: new Date(ctx.now.getTime() + seconds * 1000).toISOString(),
    });
  }
  if ((m = text.match(/^(?:cancel|delete|remove|stop)\s+(?:the\s+|my\s+)?(?:reminder\s+(?:to|about|for)\s+(.+)|(.+?)\s+reminder|(.*?)\s*timer)$/i))) {
    return tool('reminders.cancel', { reminder: m[1] ?? m[2] ?? `${m[3]} timer`.trim() });
  }

  // Routines
  if ((m = text.match(/^add\s+(.+?)\s+to\s+(?:my|the|our)\s+(.+?)\s+routine$/i))) {
    return tool('routines.add_steps', { routine: m[2], steps: splitItems(m[1]) });
  }
  if ((m = text.match(/^(?:move|change|set|reschedule)\s+(?:my|the|our)\s+(.+?)\s+routine\s+(?:to|for)\s+(.+)$/i))) {
    const when = parseNaturalDate(/\d/.test(m[2]) && !/^at\b/i.test(m[2]) ? `at ${m[2]}` : m[2], ctx, 'start');
    if (!when.hasTime || !when.date) return clarify(`What time should your ${m[1]} routine be?`);
    return tool('routines.set_time', { routine: m[1], time: clockOf(when.date, ctx.timezone) });
  }
  if ((m = text.match(/^(?:delete|remove|cancel)\s+(?:my|the|our)\s+(.+?)\s+routine$/i))) return tool('routines.delete', { routine: m[1] });
  if (/\b(?:my|our)\s+(?:daily\s+)?routines\b/i.test(text) && /^(?:what|show|list|read|tell|my)\b/i.test(text)) return tool('routines.list');
  if ((m = text.match(/^(?:start|begin|run|show|read|open|what(?:'s| is))\s+(?:me\s+)?(?:in\s+)?(?:my|the|our)\s+(.+?)\s+routine$/i))) {
    return tool('routines.show', { routine: m[1] });
  }
  if ((m = text.match(/^(?:create|make|add|set up|build|start|give me|plan)\s+(?:me\s+)?((?:(?:an?|my|new)\s+)+.{0,40}?)\s*\broutine\b\s*(.*)$/i))) {
    return routineFrom(m[1], m[2], ctx);
  }
  if ((m = text.match(/^(?:i(?:'ve| have)?\s+(?:just\s+)?(?:finished|completed|done|did)|complete|finish)\s+(?:my|the)\s+(.+?\s+routine)$/i))) {
    return tool('personal.complete', { item: m[1] });
  }

  // Lists
  if ((m = text.match(/^(?:add|put|include)\s+(.+?)\s+(?:to|on|onto|in)\s+(?:my|the|our)\s+(.+?)\s+list$/i)) && !TASK_LIST.test(m[2]) && !NOT_A_LIST.test(m[2])) {
    return tool('lists.add', { list: m[2], items: splitItems(m[1]) });
  }
  if (!/\btasks?\b|\bto-?do\b/i.test(text)) {
    m =
      text.match(/^(?:we(?:'re| are)|i(?:'m| am))\s+(?:all\s+)?(?:out of|running (?:low on|out of))\s+(.+)$/i) ??
      text.match(/^(?:i|we)\s+(?:need|have)\s+to\s+(?:buy|pick up)\s+(.+)$/i) ??
      text.match(/^(?:buy|pick up)\s+(?!me\b)(.+)$/i);
    if (m && m[1].length < 100) {
      const what = parseNaturalDate(m[1], ctx, 'start').rest;
      if (what) return tool('lists.add', { list: 'shopping', items: splitItems(what) });
    }
  }
  if ((m = text.match(/^(?:clear|empty|delete)\s+(?:all of\s+)?(?:my|the|our)\s+(.+?)\s+list$/i)) && !TASK_LIST.test(m[1])) {
    return tool('lists.clear', { list: m[1] });
  }
  if ((m = text.match(/^(?:remove|delete|take|cross|check|tick)\s+(?:off\s+)?(.+?)\s+(?:off(?: of)?|from)\s+(?:my|the|our)\s+(.+?)\s+list$/i)) && !TASK_LIST.test(m[2])) {
    return tool('lists.check', { list: m[2], items: splitItems(m[1]) });
  }
  if ((m = text.match(/^(?:i|we)(?:'ve| have)?\s+(?:just\s+)?(?:bought|picked up)\s+(.+)$/i))) {
    return tool('lists.check', { list: 'shopping', items: splitItems(m[1]) }, true);
  }
  if (/^(?:what(?:'s| is| are)|show|read|list)\s+(?:me\s+)?(?:all\s+)?(?:my|the|our)\s+lists$/i.test(text)) return tool('lists.show');
  if (/^what (?:do|should) (?:i|we) (?:need to |have to )?(?:buy|get from the (?:shop|store|market))\b/i.test(text)) return tool('lists.show', { list: 'shopping' });
  if (
    (m = text.match(/^(?:what(?:'s| is)|show|read|get|give|tell|open|check)\s+(?:me\s+)?(?:out\s+)?(?:(?:is\s+)?on\s+)?(?:my|the|our)\s+(.+?)\s+list$/i)) &&
    !TASK_LIST.test(m[1]) && !NOT_A_LIST.test(m[1])
  ) {
    return tool('lists.show', { list: m[1] });
  }

  // To-dos
  if ((m = text.match(/^(?:delete|remove)\s+(?:the\s+|my\s+)?(?:personal\s+)?to-?\s?do\s+(.+)$/i))) return tool('personal.delete', { item: m[1] });
  if ((m = text.match(/^i(?:'ve| have)?\s+(?:just\s+)?(?:done|did|finished|completed)\s+(?:(?:my|the)\s+)?(.+)$/i))) {
    return tool('personal.complete', { item: m[1] }, true);
  }

  // Planning a part of life
  if ((m = text.match(/\b(?:plan|organi[sz]e|arrange)\s+(?:out\s+)?(?:my|our|the)\s+(personal|home|work)?\s*(day|evening|morning|night|weekend|saturday|sunday)\b/i)) && (m[1] || !/^day$/i.test(m[2]))) {
    const scope = /work/i.test(m[1] ?? '') ? 'work' : 'personal';
    const today = localDateString(ctx.now, ctx.timezone);
    let date = parseDay(text, ctx);
    if (/weekend/i.test(m[2])) {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      date = weekday === 0 || weekday === 6 ? today : addDays(today, 6 - weekday);
    } else if (!/\b(?:tomorrow|on|next|this)\b|saturday|sunday/i.test(text)) {
      date = undefined;
    }
    return tool('planner.propose', { scope, ...(date ? { date } : {}) });
  }

  // Weather
  if (/\bweather\b|\bforecast\b|\bwill it rain\b|\bis it (?:going to rain|raining|hot|cold)\b/i.test(text) && !/^(?:how|why|explain|write)\b(?!'s| is)/i.test(text) && text.length < 90) {
    const place = text.match(/\b(?:in|for|at)\s+(?!the\b|my\b|today|tomorrow|this|next)([A-Za-z][A-Za-z .'-]{1,40}?)(?:\s+(?:today|tomorrow|now|right now|tonight))?\??$/i)?.[1];
    return tool('web.weather', { dayOffset: /\btomorrow\b/i.test(text) ? 1 : 0, ...(place ? { place } : {}) });
  }
  return null;
}

/** Whether the text refers to the user, or to something said earlier, rather than only to the outside world. */
export function isPersonal(text: string): boolean {
  return /\b(?:i|my|me|mine|we|our|us|you|your|this|that|it|he|she|they|him|his|her|them|their)\b/i.test(text);
}

/** A question about the outside world, whose answer the model may not know or may have out of date. */
/** The part of a question worth searching for, without words that speech recognition got wrong before it. */
export function searchTerms(text: string): string {
  const fact = text.match(WORLD_FACT);
  return fact ? text.slice(fact.index) : text;
}

const WORLD_FACT = /\b(?:president|prime minister|king|queen|capital|population|ceo|governor|chief minister|captain|founder|currency)\s+of\s+\w/i;

export function isFactQuestion(message: string): boolean {
  const text = message.replace(/^(?:and|so|well|now|okay|ok|actually|always|also|i want to know|i'd like to know|can you tell me)[\s,]+/i, '');
  // The start of a question is what speech recognition most often gets wrong, so "… the president of Pakistan" is enough.
  if (WORLD_FACT.test(text) && text.length < 90 && !isPersonal(text) && !/\b(?:write|draft|story|poem|essay|speech|translate|imagine)\b/i.test(text)) return true;
  return (
    text.length < 160 &&
    /^(?:do you know\s+|tell me\s+)?(?:who|what|when|where|which|how (?:many|much|old|tall|big|far|long|high)|(?:search|look up|google|tell me about))\b/i.test(text) &&
    !isPersonal(text.replace(/^(?:do you know|tell me)\b/i, '')) &&
    !/\d\s*(?:[-+*/x×÷%]|plus|minus|times|divided)\s*\d/i.test(text)
  );
}

export function mayBeOutOfDate(text: string): boolean {
  return /\b(?:current(?:ly)?|now|latest|newest|today|recent|president|prime minister|minister|governor|mayor|ceo|king|queen|champions?|captain|coach|price|cost|population|richest|news|score|won|winner)\b/i.test(text);
}

/** The corrected fact, when the user puts Jarvis right: "No, the president is…", "the current president is…". */
export function correctionIn(text: string, isQuestion: boolean): string | null {
  if (isQuestion || text.length > 250) return null;
  const said = text.match(/^(?:(?:no|nope|wrong|incorrect|actually|correction|not (?:true|correct|right)|that(?:'s| is| was) (?:wrong|incorrect|not (?:right|correct|true))|you(?:'re| are) (?:wrong|mistaken|incorrect))\b[\s,.:;!-]+)+(.+)$/i)?.[1];
  const fact = said ?? (/^the\s+(?:current|new|present|latest)\s/i.test(text) ? text : null);
  if (!fact || !/\s(?:is|are|was|were)\s|\bnot\s/i.test(fact) || fact.split(' ').length < 4 || /^(?:i|please|can|do|let)\b/i.test(fact)) return null;
  return capital(fact);
}
