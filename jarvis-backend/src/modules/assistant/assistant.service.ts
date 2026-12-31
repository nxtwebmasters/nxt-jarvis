import crypto from 'crypto';
import { Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { openJarvisProvider } from '../models/openjarvis.provider';
import { modelRouterService } from '../models/model-router.service';
import { AIMessage } from '../models/ai-provider.interface';
import { AppError } from '../../common/errors/app-error';
import { logger } from '../../infrastructure/logger/logger';
import { AGENT_DEFINITIONS } from '../orchestration/agent.definitions';
import { UsersService } from '../users/users.service';
import { AssistantEngine, EngineResult } from './assistant.engine';
import { detectIntent } from './intent';

// Most recent messages sent to the model with each request.
const HISTORY_LIMIT = 24;

const activeStreams = new Map<string, { userId: string; controller: AbortController }>();

function writeSse(res: Response, event: string, data: unknown): void {
  if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export class AssistantService {
  static stopStream(userId: string, streamId: string): boolean {
    const stream = activeStreams.get(streamId);
    if (!stream || stream.userId !== userId) return false;
    stream.controller.abort();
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
    const { userId, model, regenerate, res } = params;

    let conversation = params.conversationId
      ? await prisma.conversation.findFirst({ where: { id: params.conversationId, userId } })
      : null;
    if (params.conversationId && !conversation) {
      throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    }
    conversation ??= await prisma.conversation.create({
      data: {
        userId,
        title: params.message.slice(0, 60),
        agentName: params.agentName ?? 'personal-assistant',
        modelName: model,
      },
    });

    let history = await this.loadRecentHistory(conversation.id);
    let message = params.message;
    if (regenerate) {
      const [question, answer] = history.slice(-2);
      if (question?.role !== 'user' || answer?.role !== 'assistant') {
        throw new AppError('CONFLICT', 'There is no reply to regenerate.', 409);
      }
      // Repeating a command could, for example, create the same task twice.
      if ((answer.metadata as any)?.tool) {
        throw new AppError('CONFLICT', 'That reply came from an action, so it cannot be regenerated.', 409);
      }
      await prisma.message.delete({ where: { id: answer.id } });
      message = question.content;
      history = history.slice(0, -2);
    } else {
      await prisma.message.create({ data: { conversationId: conversation.id, role: 'user', content: message } });
    }

    const [health, context, settings] = await Promise.all([
      openJarvisProvider.healthCheck(),
      UsersService.getDateContext(userId),
      UsersService.getSettings(userId),
    ]);
    const preferred = [model, conversation.modelName, settings.defaultModel].find(
      (name) => name && health.installedModels.includes(name)
    );
    const resolved = modelRouterService.resolveModel('simple_chat', health.installedModels, preferred ?? undefined);

    // "Remind me to call Ali" -> "When?" -> "tomorrow at 3" is one request.
    const awaiting = (history.at(-1)?.metadata as any)?.awaiting as string | undefined;
    const request = awaiting && !detectIntent(message, context) ? `${awaiting} ${message}` : message;

    const streamId = crypto.randomUUID();
    const controller = new AbortController();
    activeStreams.set(streamId, { userId, controller });
    res.on('close', () => controller.abort());

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    writeSse(res, 'meta', { streamId, conversationId: conversation.id, model: resolved.model });

    let content = '';
    let result: EngineResult = {};
    let failure: { code: string; message: string } | undefined;
    try {
      result = await AssistantEngine.run({
        userId,
        message: request,
        context,
        model: resolved.model,
        history: history.map((m) => ({ role: m.role as AIMessage['role'], content: m.content })),
        systemPrompt: AGENT_DEFINITIONS[conversation.agentName]?.systemPrompt,
        signal: controller.signal,
        onText: (text) => {
          content += text;
          writeSse(res, 'token', { content: text });
        },
      });
    } catch (err: any) {
      if (!controller.signal.aborted) {
        logger.error('Chat failed', { error: err?.message });
        failure = {
          code: err?.code ?? 'STREAM_ERROR',
          message: err instanceof AppError ? err.message : 'Something went wrong. Please try again.',
        };
      }
    } finally {
      activeStreams.delete(streamId);
    }

    try {
      const byModel = !result.tool && !result.fixed && !result.awaiting;
      // Keep whatever was said, including a reply the user stopped early.
      if (content) {
        const metadata = JSON.parse(JSON.stringify({ ...result, stopped: controller.signal.aborted || undefined }));
        const saved = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content,
            modelUsed: byModel ? resolved.model : null,
            metadata,
          },
        });
        await prisma.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
        if (!failure) {
          writeSse(res, 'done', {
            messageId: saved.id,
            conversationId: conversation.id,
            model: byModel ? resolved.model : null,
            metadata,
          });
        }
      } else if (!failure && !controller.signal.aborted) {
        failure = { code: 'EMPTY_REPLY', message: 'The model returned an empty reply. Please try again.' };
      }
      if (failure) writeSse(res, 'error', failure);
    } catch (err: any) {
      logger.error('Could not save the reply', { error: err?.message });
      writeSse(res, 'error', { code: 'SAVE_FAILED', message: 'The reply could not be saved.' });
    } finally {
      res.end();
    }
  }
}
