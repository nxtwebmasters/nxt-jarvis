const FALLBACK_TIMEZONE = 'UTC';

/** Returns the timezone if the runtime recognises it, otherwise UTC. */
export function safeTimezone(timezone?: string | null): string {
  if (!timezone) return FALLBACK_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return timezone;
  } catch {
    return FALLBACK_TIMEZONE;
  }
}

function wallClock(date: Date, timezone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Calendar date (YYYY-MM-DD) of an instant, as seen in the given timezone. */
export function localDateString(date: Date, timezone: string): string {
  const p = wallClock(date, timezone);
  return `${p.year}-${p.month}-${p.day}`;
}

function offsetMs(date: Date, timezone: string): number {
  const p = wallClock(date, timezone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Instant at which the given timezone's clock shows `hour`:00 on `dateStr` (YYYY-MM-DD). */
export function localHourToDate(dateStr: string, hour: number, timezone: string): Date {
  const wall = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:00:00Z`).getTime();
  // Second pass corrects the offset when the first guess lands across a DST change.
  const guess = wall - offsetMs(new Date(wall), timezone);
  return new Date(wall - offsetMs(new Date(guess), timezone));
}
