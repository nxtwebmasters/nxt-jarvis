import crypto from 'crypto';
import { Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { openJarvisProvider } from '../models/openjarvis.provider';
import { modelRouterService } from '../models/model-router.service';
import { AIMessage } from '../models/ai-provider.interface';
import { AppError } from '../../common/errors/app-error';

// Most recent messages sent to the model with each request.
const HISTORY_LIMIT = 24;

const activeStreams = new Map<string, AbortController>();

function writeSse(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export class AssistantService {
  static stopStream(streamId: string): boolean {
    const controller = activeStreams.get(streamId);
    if (!controller) return false;
    controller.abort();
    activeStreams.delete(streamId);
    return true;
  }

  static async loadRecentHistory(conversationId: string) {
    const newestFirst = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    return newestFirst.reverse();
  }

  static async streamChat(params: {
    userId: string;
    conversationId?: string;
    message: string;
    model?: string;
    agentName?: string;
    regenerate?: boolean;
    res: Response;
  }): Promise<void> {
    const { userId, message, model, agentName, regenerate, res } = params;

    let conversation = params.conversationId
      ? await prisma.conversation.findFirst({ where: { id: params.conversationId, userId } })
      : null;

    if (params.conversationId && !conversation) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          userId,
          title: message.slice(0, 60) || 'New Conversation',
          agentName: agentName ?? 'personal-assistant',
          modelName: model,
        },
      });
    }

    if (regenerate) {
      const lastAssistant = await prisma.message.findFirst({
        where: { conversationId: conversation.id, role: 'assistant' },
        orderBy: { createdAt: 'desc' },
      });
      if (lastAssistant) {
        await prisma.message.delete({ where: { id: lastAssistant.id } });
      }
    } else {
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'user',
          content: message,
        },
      });
    }

    const history = await this.loadRecentHistory(conversation.id);

    const health = await openJarvisProvider.healthCheck();
    const resolved = modelRouterService.resolveModel(
      'simple_chat',
      health.installedModels,
      model ?? conversation.modelName ?? undefined
    );

    const systemPrompt: AIMessage = {
      role: 'system',
      content:
        'You are JARVIS, a local-first personal AI assistant. Be concise, accurate, and helpful. Never fabricate tool results, tasks, or calendar events.',
    };

    const messages: AIMessage[] = [
      systemPrompt,
      ...history.map((m) => ({
        role: m.role as AIMessage['role'],
        content: m.content,
      })),
    ];

    const streamId = crypto.randomUUID();
    const abortController = new AbortController();
    activeStreams.set(streamId, abortController);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    writeSse(res, 'meta', {
      streamId,
      conversationId: conversation.id,
      model: resolved.model,
    });

    let fullContent = '';
    let latencyMs: number | undefined;

    try {
      for await (const chunk of openJarvisProvider.generate({
        messages,
        model: resolved.model,
        signal: abortController.signal,
      })) {
        if (chunk.content) {
          fullContent += chunk.content;
          writeSse(res, 'token', { content: chunk.content });
        }
        if (chunk.done) {
          latencyMs = chunk.latencyMs;
        }
      }

      const savedMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'assistant',
          content: fullContent || '(No response generated)',
          modelUsed: resolved.model,
          metadata: latencyMs !== undefined ? { latencyMs } : undefined,
        },
      });

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });

      writeSse(res, 'done', {
        messageId: savedMessage.id,
        conversationId: conversation.id,
        model: resolved.model,
        latencyMs,
      });
    } catch (err: any) {
      writeSse(res, 'error', {
        code: err?.code ?? 'STREAM_ERROR',
        message: err?.message ?? 'Streaming failed.',
      });
    } finally {
      activeStreams.delete(streamId);
      res.end();
    }
  }
}
