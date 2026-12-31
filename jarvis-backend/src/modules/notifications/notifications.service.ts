import { prisma } from '../../infrastructure/database/prisma';
import { UsersService } from '../users/users.service';

export class NotificationsService {
  static async create(userId: string, input: { title: string; body: string; category?: string }) {
    const category = input.category ?? 'SYSTEM';
    // A reminder is something the user asked for, so it is never merged or silenced.
    if (category !== 'REMINDER') {
      const existing = await prisma.notification.findFirst({
        where: {
          userId,
          title: input.title,
          body: input.body,
          isRead: false,
          createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
        },
      });
      if (existing) return existing;
    }
    const silent = category !== 'REMINDER' && (await UsersService.isQuietNow(userId));

    return prisma.notification.create({
      data: { userId, title: input.title, body: input.body, category, channel: silent ? 'SILENT' : 'IN_APP' },
    });
  }

  static async list(userId: string) {
    const [notifications, unread] = await Promise.all([
      prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);
    return { notifications, unread };
  }

  static async markRead(userId: string, id?: string) {
    await prisma.notification.updateMany({ where: { userId, ...(id ? { id } : {}) }, data: { isRead: true } });
    return { updated: true };
  }

  static async clear(userId: string) {
    const { count } = await prisma.notification.deleteMany({ where: { userId, isRead: true } });
    return { deleted: count };
  }
}
