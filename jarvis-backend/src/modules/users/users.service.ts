import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { safeTimezone, toWallClockUtc } from '../../common/timezone';
import { DateContext } from '../../common/natural-date';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm.');

export const updateSettingsSchema = z
  .object({
    displayName: z.string().trim().min(1).max(100),
    timezone: z.string().refine((tz) => safeTimezone(tz) === tz, 'Unknown timezone.'),
    workdayStart: time,
    workdayEnd: time,
    defaultModel: z.string().min(1).max(200),
    voiceEnabled: z.boolean(),
    quietHoursEnabled: z.boolean(),
    quietHoursStart: time,
    quietHoursEnd: time,
    dayStart: time,
    dayEnd: time,
    workDays: z.string().regex(/^[0-6](?:-[0-6])?(?:,[0-6](?:-[0-6])?)*$/, 'Choose the days.'),
    location: z.string().trim().max(100).nullable(),
    webLookups: z.boolean(),
    vocabulary: z.string().trim().max(500).nullable(),
    voice: z.string().regex(/^[a-z_]{1,40}$/).nullable(),
  })
  .partial();

export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

export class UsersService {
  static async getSettings(userId: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { preferences: true } });
    const p = user.preferences;
    return {
      email: user.email,
      displayName: user.displayName,
      timezone: safeTimezone(user.timezone),
      workdayStart: p?.workdayStart ?? '09:00',
      workdayEnd: p?.workdayEnd ?? '18:00',
      defaultModel: p?.defaultModel ?? 'qwen2.5:1.5b',
      voiceEnabled: p?.voiceEnabled ?? false,
      quietHoursEnabled: p?.quietHoursEnabled ?? false,
      quietHoursStart: p?.quietHoursStart ?? '22:00',
      quietHoursEnd: p?.quietHoursEnd ?? '08:00',
      dayStart: p?.dayStart ?? '07:00',
      dayEnd: p?.dayEnd ?? '22:30',
      workDays: p?.workDays ?? '1-5',
      location: p?.location ?? null,
      webLookups: p?.webLookups ?? false,
      vocabulary: p?.vocabulary ?? null,
      voice: p?.voice ?? null,
    };
  }

  static async updateSettings(userId: string, input: UpdateSettings) {
    const { displayName, timezone, ...preferences } = input;
    await prisma.user.update({
      where: { id: userId },
      data: {
        displayName,
        timezone,
        preferences: { upsert: { create: preferences, update: preferences } },
      },
    });
    return this.getSettings(userId);
  }

  static async getDateContext(userId: string): Promise<DateContext> {
    const s = await this.getSettings(userId);
    return { now: new Date(), timezone: s.timezone, workdayStart: s.workdayStart, workdayEnd: s.workdayEnd };
  }

  static async isQuietNow(userId: string, now = new Date()): Promise<boolean> {
    const s = await this.getSettings(userId);
    if (!s.quietHoursEnabled || s.quietHoursStart === s.quietHoursEnd) return false;
    const current = toWallClockUtc(now, s.timezone).toISOString().slice(11, 16);
    return s.quietHoursStart < s.quietHoursEnd
      ? current >= s.quietHoursStart && current < s.quietHoursEnd
      : current >= s.quietHoursStart || current < s.quietHoursEnd;
  }
}
