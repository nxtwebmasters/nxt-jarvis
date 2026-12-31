import { prisma } from '../../infrastructure/database/prisma';
import { env } from '../../config/env';
import { decryptSecret, encryptSecret } from '../../infrastructure/security/crypto';
import { LeadDeskCredentials } from './leaddesk.types';
import { AppError } from '../../common/errors/app-error';

const settingKey = (userId: string) => `leaddesk_config:${userId}`;

export class LeadDeskAuth {
  static async saveConfig(
    userId: string,
    config: { apiUrl?: string; extensionToken: string; orgId?: string }
  ): Promise<void> {
    const encryptedToken = encryptSecret(config.extensionToken.trim());
    await prisma.systemSetting.upsert({
      where: { key: settingKey(userId) },
      create: {
        key: settingKey(userId),
        value: {
          apiUrl: config.apiUrl ?? env.LEADDESK_API_URL,
          encryptedToken,
          orgId: config.orgId ?? env.LEADDESK_ORG_ID ?? null,
        },
      },
      update: {
        value: {
          apiUrl: config.apiUrl ?? env.LEADDESK_API_URL,
          encryptedToken,
          orgId: config.orgId ?? env.LEADDESK_ORG_ID ?? null,
        },
      },
    });
  }

  static async isConfigured(userId: string): Promise<boolean> {
    return this.getCredentials(userId).then(() => true, () => false);
  }

  static async getCredentials(userId: string): Promise<LeadDeskCredentials> {
    const row = await prisma.systemSetting.findUnique({ where: { key: settingKey(userId) } });
    if (row?.value && typeof row.value === 'object') {
      const val = row.value as Record<string, any>;
      if (val.encryptedToken) {
        return {
          apiUrl: (val.apiUrl || env.LEADDESK_API_URL).replace(/\/$/, ''),
          extensionToken: decryptSecret(val.encryptedToken),
          orgId: val.orgId || undefined,
        };
      }
    }

    if (env.LEADDESK_EXTENSION_TOKEN) {
      return {
        apiUrl: env.LEADDESK_API_URL.replace(/\/$/, ''),
        extensionToken: env.LEADDESK_EXTENSION_TOKEN,
        orgId: env.LEADDESK_ORG_ID || undefined,
      };
    }

    throw new AppError(
      'LEADDESK_NOT_CONFIGURED',
      'LeadDesk is not connected yet. Add your LeadDesk token on the LeadDesk page.',
      412
    );
  }
}
