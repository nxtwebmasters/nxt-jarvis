import * as chrono from 'chrono-node';
import { toWallClockUtc, wallClockToDate } from './timezone';

export interface DateContext {
  now: Date;
  timezone: string;
  /** "HH:mm"; used for phrases such as "tomorrow" or "end of day" that do not name a time. */
  workdayStart: string;
  workdayEnd: string;
}

export interface ParsedDate {
  date: Date | null;
  hasTime: boolean;
  /** Five-field cron expression in the user's timezone, for "every day at 8am". */
  cron?: string;
  /** The input with the date phrases removed. */
  rest: string;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const LEAD_IN = /(?:\b(?:by|on|due|before|at|for|from|until|till|to|starting|this)\s+)*$/i;

const clock = (hhmm: string) => {
  const [hour, minute] = hhmm.split(':').map(Number);
  return { hour: hour || 0, minute: minute || 0 };
};
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '');

function recurrenceDays(text: string): { days: string; match: string } | null {
  const m = text.match(
    /\b(?:every\s+(day|morning|evening|night|weekday|week\s?day|work\s?day|sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?|(daily)|(on weekdays))\b/i
  );
  if (!m) return null;
  const unit = (m[1] ?? m[2] ?? m[3]).toLowerCase();
  const weekday = WEEKDAYS.indexOf(unit);
  const days = weekday >= 0 ? String(weekday) : /week|work/.test(unit) ? '1-5' : '*';
  return { days, match: m[0] };
}

/**
 * Finds dates and times in the user's own words, in their timezone.
 * Dates are resolved here and never by the language model, which tends to invent times.
 */
export function parseNaturalDate(input: string, ctx: DateContext, defaultTime: 'start' | 'end'): ParsedDate {
  const start = clock(ctx.workdayStart);
  const end = clock(ctx.workdayEnd);
  const at = (t: { hour: number; minute: number }) => `${t.hour}:${String(t.minute).padStart(2, '0')}`;

  let text = input
    .replace(/\bafter lunch\b/gi, 'at 14:00')
    .replace(/\b(?:by |at |before )?(?:the )?end of (?:the )?day\b|\beod\b|\bafter work\b/gi, `at ${at(end)}`)
    .replace(/\bfirst thing\b/gi, `at ${at(start)}`);

  const recurrence = recurrenceDays(text);
  if (recurrence) {
    const partOfDay = /morning/i.test(recurrence.match) ? ' in the morning' : /evening|night/i.test(recurrence.match) ? ' in the evening' : '';
    text = text.replace(recurrence.match, partOfDay);
  }

  // Chrono sees the user's wall clock as if it were UTC, so its fields can be read back directly.
  const wallNow = toWallClockUtc(ctx.now, ctx.timezone);
  const results = chrono.parse(text, { instant: wallNow, timezone: 0 }, { forwardDate: true }).filter((r) => {
    const hasDay = r.start.isCertain('day') || r.start.isCertain('weekday');
    const hasClock = r.start.isCertain('hour') || /morning|afternoon|evening|night|noon/i.test(r.text);
    // "May report" or "2027 budget" names a thing, not a deadline.
    return hasDay || hasClock;
  });

  if (!results.length) {
    if (!recurrence) return { date: null, hasTime: false, rest: clean(input) };
    return { date: null, hasTime: false, cron: `${start.minute} ${start.hour} * * ${recurrence.days}`, rest: clean(text) };
  }

  const saysTime = (r: chrono.ParsedResult) =>
    r.start.isCertain('hour') || /morning|afternoon|evening|night|noon/i.test(r.text);
  const dayPart = results.find((r) => r.start.isCertain('day') || r.start.isCertain('weekday'));
  const timePart = results.find(saysTime);
  const day = (dayPart ?? timePart!).start;
  const time = timePart
    ? { hour: timePart.start.get('hour') ?? 0, minute: timePart.start.get('minute') ?? 0 }
    : defaultTime === 'start'
      ? start
      : end;

  let rest = text;
  for (const r of [...results].sort((a, b) => b.index - a.index)) {
    rest = `${rest.slice(0, r.index).replace(LEAD_IN, '')} ${rest.slice(r.index + r.text.length)}`;
  }

  if (recurrence) {
    return { date: null, hasTime: Boolean(timePart), cron: `${time.minute} ${time.hour} * * ${recurrence.days}`, rest: clean(rest) };
  }

  const wall = { year: day.get('year')!, month: day.get('month')!, day: day.get('day')!, ...time };
  let date = wallClockToDate(wall, ctx.timezone);
  if (!dayPart && date <= ctx.now) {
    // "at 3pm" said at 4pm means tomorrow.
    date = wallClockToDate({ ...wall, day: wall.day + 1 }, ctx.timezone);
  }
  return { date, hasTime: Boolean(timePart), rest: clean(rest) };
}

/** The calendar date (YYYY-MM-DD) the user is asking about; undefined when they do not name one. */
export function parseDay(input: string, ctx: DateContext): string | undefined {
  const { date } = parseNaturalDate(input, ctx, 'start');
  return date ? toWallClockUtc(date, ctx.timezone).toISOString().slice(0, 10) : undefined;
}
