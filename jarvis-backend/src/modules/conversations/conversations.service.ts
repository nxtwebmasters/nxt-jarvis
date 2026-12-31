import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';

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
