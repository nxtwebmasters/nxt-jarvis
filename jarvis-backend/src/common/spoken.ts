import { formatDateTime } from './timezone';

/** How each heading of a written answer is said. */
const HEADINGS: Record<string, string> = {
  work: 'At work,',
  calendar: 'On your calendar,',
  routines: 'For your routines,',
  personal: 'At home,',
  'follow-ups': 'To follow up with,',
  done: 'You finished',
  'still to do': 'Still to do,',
  'from our conversations': 'From our conversations,',
  'from memory': 'From what you told me,',
};
const DAYS: Record<string, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const MONTHS: Record<string, string> = {
  Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Jun: 'June', Jul: 'July',
  Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December',
};
const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\b(could|would|should|do|does|did|is|are|was|were|have|has|had) not\b/gi, "$1n't"],
  [/\bcannot\b/gi, "can't"],
  [/\bI am\b/g, "I'm"],
  [/\bI will\b/g, "I'll"],
  [/\b(You|I) have (\d+|no|nothing|a|an|finished)\b/g, "$1've got $2"],
  [/\b've got finished\b/g, "'ve finished"],
  [/\bhere is\b/gi, "here's"],
  [/\b(it|that) is\b/gi, "$1's"],
];
/** Things that only make sense while looking at the screen. */
const SCREEN_ONLY = /\b(?:in|on|Open) (?:the )?\*\*(?:Settings|Planner|Home|LeadDesk|Automations)\*\*|^The items in bold/;
const MAX_ITEMS = 5;

function sayList(items: string[]): string {
  const said = items.slice(0, MAX_ITEMS);
  const more = items.length - said.length;
  if (more) return `${said.join('; ')}; and ${more} more, which you can see on screen.`;
  if (said.length === 1) return `${said[0]}.`;
  const separator = said.some((i) => i.includes(',')) ? '; ' : ', ';
  return `${said.slice(0, -1).join(separator)}${separator}and ${said.at(-1)}.`;
}

function sayTimes(text: string, context?: { now: Date; timezone: string }): string {
  let said = text;
  if (context) {
    const dayOf = (days: number) => formatDateTime(new Date(context.now.getTime() + days * 86_400_000), context.timezone).replace(/,? \d+:.*$/, '');
    said = said.split(`${dayOf(0)}, `).join('today at ').split(`${dayOf(1)}, `).join('tomorrow at ');
    said = said.split(dayOf(0)).join('today').split(dayOf(1)).join('tomorrow').replace(/\bon (today|tomorrow)\b/g, '$1');
  }
  return said
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d+)(, (?=\d+:))?/g, (_m, d, m, n, at) => `${DAYS[d]}, ${MONTHS[m] ?? m} ${n}${at ? ' at ' : ''}`)
    .replace(/(\d+):00(?=\s?[AP]M\b)/g, '$1')
    .replace(/\u202f/g, ' ')
    .replace(/(\d+(?::\d+)?)( [AP]M)?\s?–\s?(?=\d)/g, '$1$2 to ')
    .replace(/°C/g, ' degrees');
}

/** Rewrites an on-screen answer the way a person would say it: no lists, headings or directions to the screen. */
export function spokenForm(markdown: string, context?: { now: Date; timezone: string }): string {
  const confirm = /^([\s\S]+)\?\n\nNothing happens until you confirm\.$/.exec(markdown.trim());
  if (confirm) {
    const what = confirm[1].replace(/^Remember: "([\s\S]*)"$/, 'Remember that $1');
    return `${sayTimes(`You want me to ${what.charAt(0).toLowerCase()}${what.slice(1)}`, context)}. Shall I go ahead?`;
  }

  const parts: string[] = [];
  let items: string[] = [];
  const endList = () => {
    if (items.length) parts.push(sayList(items));
    items = [];
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const item = /^(?:[-*]|\d+\.)\s+(.*)$/.exec(line)?.[1];
    if (item) {
      items.push(
        item
          .replace(/^([\d:]+\s?[AP]M(?:–[\d:]+\s?[AP]M)?|All day): /, '$1, ')
          .replace(/\s*\((?!repeats)([^)]*)\)/g, ', $1')
          .replace(/ \(repeats\)/, ', repeating')
          .replace(/[.;]$/, '')
      );
      continue;
    }
    endList();
    const heading = /^(?:#+\s*(.+)|\*\*([^*]+)\*\*)$/.exec(line);
    const title = (heading?.[1] ?? heading?.[2])?.replace(/\*/g, '');
    if (title) {
      parts.push(HEADINGS[title.toLowerCase()] ?? `${title}:`);
      continue;
    }
    // Only this sentence is dropped, never the news next to it.
    const kept = line.split(/(?<=[.!?])\s+(?=[A-Z*])/).filter((s) => !SCREEN_ONLY.test(s));
    if (kept.length) parts.push(kept.join(' '));
  }
  endList();

  let said = sayTimes(parts.join(' ').replace(/\*\*|`|_/g, ''), context);
  for (const [written, spoken] of CONTRACTIONS) said = said.replace(written, spoken);
  // "You've got 1 open follow-up: Ali" reads well; "in LeadDesk: " before a single item does too.
  return said.replace(/\s+/g, ' ').trim();
}

/** Added to the instructions when the answer will be heard, not read. */
export const SPOKEN_STYLE =
  'Your answer will be spoken aloud, so talk the way a warm, quick-witted person talks. Use contractions and short sentences, and vary how you begin. ' +
  'No lists, headings, symbols, links or markdown. Give the answer first. One or two sentences is usually enough. ' +
  'Do not end every answer by offering more help.';
