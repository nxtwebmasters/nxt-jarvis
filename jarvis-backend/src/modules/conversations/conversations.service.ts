import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';

const SEARCH_NOISE = new Set(
  'the and for with about that this was were did our you last week month yesterday today discuss regarding'.split(' ')
);

export class ConversationsService {
  static async list(userId: string, search?: string) {
    return prisma.conversation.findMany({
      where: {
        userId,
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { messages: { some: { content: { contains: search, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
      take: 50,
    });
  }

  /** Finds the user's own earlier messages that mention every keyword. */
  static async searchMessages(userId: string, query: string) {
    const keywords = query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !SEARCH_NOISE.has(w));
    if (!keywords.length) return [];
    return prisma.message.findMany({
      where: {
        role: 'user',
        conversation: { userId },
        AND: keywords.map((w) => ({ content: { contains: w, mode: 'insensitive' as const } })),
        // Skip the question being asked right now.
        createdAt: { lt: new Date(Date.now() - 5_000) },
      },
      include: { conversation: { select: { id: true, title: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
  }

  static async create(userId: string, data: { title?: string; agentName?: string; modelName?: string }) {
    return prisma.conversation.create({
      data: {
        userId,
        title: data.title ?? 'New Conversation',
        agentName: data.agentName ?? 'personal-assistant',
        modelName: data.modelName,
      },
    });
  }

  static async getById(userId: string, conversationId: string) {
    const conv = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!conv) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }
    return conv;
  }

  static async update(
    userId: string,
    conversationId: string,
    data: { title?: string; isPinned?: boolean; agentName?: string; modelName?: string }
  ) {
    const existing = await prisma.conversation.findFirst({ where: { id: conversationId, userId } });
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }
    return prisma.conversation.update({
      where: { id: conversationId },
      data,
    });
  }

  static async clearMessages(userId: string, conversationId: string) {
    const existing = await prisma.conversation.findFirst({ where: { id: conversationId, userId } });
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }
    await prisma.message.deleteMany({ where: { conversationId } });
    return { cleared: true };
  }

  static async remove(userId: string, conversationId: string) {
    const existing = await prisma.conversation.findFirst({ where: { id: conversationId, userId } });
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }
    await prisma.conversation.delete({ where: { id: conversationId } });
    return { deleted: true };
  }

  static async setFeedback(userId: string, messageId: string, score: -1 | 0 | 1) {
    const msg = await prisma.message.findFirst({
      where: { id: messageId, conversation: { userId } },
    });
    if (!msg) {
      throw new AppError('NOT_FOUND', 'Message not found.', 404);
    }
    return prisma.message.update({
      where: { id: messageId },
      data: { feedbackScore: score },
    });
  }
}
