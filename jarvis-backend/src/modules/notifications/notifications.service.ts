import { prisma } from '../../infrastructure/database/prisma';

export class NotificationsService {
  static async create(
    userId: string,
    input: { title: string; body: string; category?: string; channel?: string }
  ) {
    // Deduplicate identical unread notifications within 1 hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const existing = await prisma.notification.findFirst({
      where: {
        userId,
        title: input.title,
        isRead: false,
        createdAt: { gte: oneHourAgo },
      },
    });
    if (existing) return existing;

    return prisma.notification.create({
      data: {
        userId,
        title: input.title,
        body: input.body,
        category: input.category ?? 'SYSTEM',
        channel: input.channel ?? 'IN_APP',
      },
    });
  }

  static async list(userId: string) {
    return prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  static async markRead(userId: string, id: string) {
    await prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return { updated: true };
  }
}
