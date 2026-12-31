import { prisma } from '../../infrastructure/database/prisma';
import { decryptSecret, encryptSecret } from '../../infrastructure/security/crypto';
import { AppError } from '../../common/errors/app-error';

export interface EmailProviderConfig {
  provider: 'gmail' | 'outlook' | 'imap';
  host?: string;
  port?: number;
  username: string;
  encryptedSecret: string;
}

export interface EmailSummary {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  receivedAt: string;
}

export class EmailIntegrationService {
  private static key(userId: string) {
    return `email_config:${userId}`;
  }

  static async saveConfig(
    userId: string,
    config: { provider: 'gmail' | 'outlook' | 'imap'; host?: string; port?: number; username: string; secret: string }
  ) {
    await prisma.systemSetting.upsert({
      where: { key: this.key(userId) },
      create: {
        key: this.key(userId),
        value: {
          provider: config.provider,
          host: config.host,
          port: config.port,
          username: config.username,
          encryptedSecret: encryptSecret(config.secret),
        },
      },
      update: {
        value: {
          provider: config.provider,
          host: config.host,
          port: config.port,
          username: config.username,
          encryptedSecret: encryptSecret(config.secret),
        },
      },
    });
    return { configured: true, provider: config.provider };
  }

  static async getStatus(userId: string) {
    const row = await prisma.systemSetting.findUnique({ where: { key: this.key(userId) } });
    if (!row) return { configured: false };
    const val = row.value as any;
    return { configured: true, provider: val.provider, username: val.username };
  }

  static async requestSendApproval(userId: string, draft: { to: string; subject: string; body: string }) {
    const row = await prisma.systemSetting.findUnique({ where: { key: this.key(userId) } });
    if (!row) {
      throw new AppError('EMAIL_NOT_CONFIGURED', 'Email integration is optional and not yet configured.', 412);
    }
    // Decrypt check ensures credential integrity without exposing it
    decryptSecret((row.value as any).encryptedSecret);

    return prisma.approvalRequest.create({
      data: {
        userId,
        actionType: 'EMAIL_SEND',
        description: `Send email to ${draft.to}: "${draft.subject}"`,
        payload: draft,
      },
    });
  }
}
