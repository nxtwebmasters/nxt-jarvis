import { Router, Request, Response, NextFunction } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { AssistantController } from './assistant.controller';
import { env } from '../../config/env';
import { sendError, sendSuccess } from '../../common/response';

export const assistantRouter = Router();

assistantRouter.use(authenticateJwt);

assistantRouter.post('/chat', AssistantController.chat);
assistantRouter.post('/chat/:streamId/stop', AssistantController.stop);

assistantRouter.get('/voice/status', async (_req: Request, res: Response) => {
  try {
    const r = await fetch(`${env.JARVIS_VOICE_URL}/health`);
    const json = await r.json();
    return sendSuccess(res, json);
  } catch (err: any) {
    return sendSuccess(res, { status: 'down', error: err?.message ?? 'Voice service unreachable' });
  }
});

assistantRouter.post('/voice/synthesize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const text = req.body?.text;
    if (!text || typeof text !== 'string') {
      return sendError(res, 'VALIDATION_ERROR', 'text is required.', 400);
    }
    const r = await fetch(`${env.JARVIS_VOICE_URL}/v1/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!r.ok) {
      return sendError(res, 'VOICE_UNAVAILABLE', await r.text(), 503);
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'audio/wav');
    return res.send(buf);
  } catch (err) {
    return next(err);
  }
});
