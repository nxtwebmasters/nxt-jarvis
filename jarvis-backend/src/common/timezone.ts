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
  const [year, month, day] = dateStr.split('-').map(Number);
  return wallClockToDate({ year, month, day, hour, minute: 0 }, timezone);
}

/** Instant at which the given timezone's clock shows this wall-clock time. Months are 1-based. */
export function wallClockToDate(
  wall: { year: number; month: number; day: number; hour: number; minute: number },
  timezone: string
): Date {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const guess = asUtc - offsetMs(new Date(asUtc), timezone);
  return new Date(asUtc - offsetMs(new Date(guess), timezone));
}

/** A Date whose UTC fields equal the wall clock in the given timezone. For calendar maths only. */
export function toWallClockUtc(date: Date, timezone: string): Date {
  return new Date(date.getTime() + offsetMs(date, timezone));
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value: Date | string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export function formatTime(value: Date | string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(
    new Date(value)
  );
}
