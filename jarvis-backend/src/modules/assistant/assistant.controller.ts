import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AssistantService } from './assistant.service';
import { sendError, sendSuccess } from '../../common/response';

const chatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(20_000),
  model: z.string().optional(),
  agentName: z.string().optional(),
  regenerate: z.boolean().optional(),
  spoken: z.boolean().optional(),
});

export class AssistantController {
  static async chat(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid chat payload.', 400, parsed.error.flatten());
      }

      await AssistantService.streamChat({
        userId: req.user!.userId,
        ...parsed.data,
        res,
      });
    } catch (err) {
      if (!res.headersSent) {
        return next(err);
      }
      res.end();
    }
  }

  static stop(req: Request, res: Response) {
    const stopped = AssistantService.stopStream(req.user!.userId, req.params.streamId);
    return sendSuccess(res, { streamId: req.params.streamId, stopped });
  }
}
