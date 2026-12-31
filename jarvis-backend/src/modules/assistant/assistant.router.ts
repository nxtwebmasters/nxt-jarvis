import express, { Router } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { parseBody, route } from '../../common/async-route';
import { AppError } from '../../common/errors/app-error';
import { env } from '../../config/env';
import { AssistantController } from './assistant.controller';

const synthesizeSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  speed: z.number().min(0.5).max(2).default(1),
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
    return (await callVoice('/v1/voice/transcribe', { method: 'POST', body: form })).json();
  })
);

assistantRouter.post('/voice/synthesize', async (req, res, next) => {
  try {
    const body = JSON.stringify(parseBody(synthesizeSchema, req.body));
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
