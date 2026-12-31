import { prisma } from '../../infrastructure/database/prisma';
import { encryptSecret } from '../../infrastructure/security/crypto';
import { LeadDeskService } from '../leaddesk/leaddesk.service';

export class CalendarIntegrationService {
  private static key(userId: string) {
    return `calendar_config:${userId}`;
  }

  static async saveProviderConfig(
    userId: string,
    config: { provider: 'google' | 'outlook' | 'caldav'; calendarUrl?: string; tokenOrPassword: string }
  ) {
    await prisma.systemSetting.upsert({
      where: { key: this.key(userId) },
      create: {
        key: this.key(userId),
        value: {
          provider: config.provider,
          calendarUrl: config.calendarUrl,
          encryptedToken: encryptSecret(config.tokenOrPassword),
        },
      },
      update: {
        value: {
          provider: config.provider,
          calendarUrl: config.calendarUrl,
          encryptedToken: encryptSecret(config.tokenOrPassword),
        },
      },
    });
    return { configured: true, provider: config.provider };
  }

  static async listActualEvents(userId: string) {
    // LeadDesk calendar events are the primary local-first source when external providers are not configured
    try {
      const events = await LeadDeskService.listCalendarEvents(userId);
      return { source: 'leaddesk', events };
    } catch {
      return { source: 'none', events: [] };
    }
  }
}
