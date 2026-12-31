import express, { Router } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { parseBody, route } from '../../common/async-route';
import { AppError } from '../../common/errors/app-error';
import { env } from '../../config/env';
import { UsersService } from '../users/users.service';
import { AssistantController } from './assistant.controller';
import { AssistantEngine } from './assistant.engine';

const synthesizeSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  speed: z.number().min(0.5).max(2).default(1),
  /** Only given to try out a voice; otherwise the one from Settings is used. */
  voice: z.string().max(40).optional(),
});

async function callVoice(path: string, init: RequestInit): Promise<globalThis.Response> {
  let res: globalThis.Response;
  try {
    res = await fetch(`${env.JARVIS_VOICE_URL}${path}`, { ...init, signal: AbortSignal.timeout(120_000) });
  } catch {
    throw new AppError('VOICE_UNAVAILABLE', 'The voice service is not responding.', 503);
  }
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as any)?.detail;
    throw new AppError(
      'VOICE_ERROR',
      typeof detail === 'string' ? detail : 'The voice service could not process that.',
      res.status >= 500 ? 503 : 422
    );
  }
  return res;
}

export const assistantRouter = Router();

assistantRouter.use(authenticateJwt);

assistantRouter.post('/chat', AssistantController.chat);
assistantRouter.post('/chat/:streamId/stop', AssistantController.stop);

// Loads the model while the user is still speaking, so the first answer is not slow.
assistantRouter.post('/warm', route(async (req) => ({ warm: await AssistantEngine.warm(req.user!.userId, req.body?.spoken === true) })));

assistantRouter.get(
  '/voice/status',
  route(() => callVoice('/health', {}).then((r) => r.json()).catch(() => ({ status: 'down' })))
);

assistantRouter.post(
  '/voice/transcribe',
  express.raw({ type: ['audio/*', 'video/webm'], limit: '20mb' }),
  route(async (req) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new AppError('VALIDATION_ERROR', 'No audio received.', 400);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(req.body)]), 'speech');
    const { displayName, vocabulary } = await UsersService.getSettings(req.user!.userId);
    form.append('vocabulary', [displayName, vocabulary].filter(Boolean).join(', '));
    return (await callVoice('/v1/voice/transcribe', { method: 'POST', body: form })).json();
  })
);

assistantRouter.post('/voice/synthesize', async (req, res, next) => {
  try {
    const input = parseBody(synthesizeSchema, req.body);
    const voice = input.voice ?? (await UsersService.getSettings(req.user!.userId)).voice ?? undefined;
    const body = JSON.stringify({ ...input, voice });
    const audio = await callVoice('/v1/voice/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    res.setHeader('Content-Type', 'audio/wav');
    res.send(Buffer.from(await audio.arrayBuffer()));
  } catch (err) {
    next(err);
  }
});
