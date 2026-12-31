import { Request, Response, NextFunction } from 'express';
import { ConversationsService } from './conversations.service';
import {
  createConversationSchema,
  messageFeedbackSchema,
  updateConversationSchema,
} from './conversations.types';
import { sendError, sendSuccess } from '../../common/response';

export class ConversationsController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const conversations = await ConversationsService.list(req.user!.userId, search);
      return sendSuccess(res, { conversations });
    } catch (err) {
      return next(err);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createConversationSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid conversation payload.', 400, parsed.error.flatten());
      }
      const conversation = await ConversationsService.create(req.user!.userId, parsed.data);
      return sendSuccess(res, { conversation }, 201);
    } catch (err) {
      return next(err);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const conversation = await ConversationsService.getById(req.user!.userId, req.params.id);
      return sendSuccess(res, { conversation });
    } catch (err) {
      return next(err);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = updateConversationSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid update payload.', 400, parsed.error.flatten());
      }
      const conversation = await ConversationsService.update(req.user!.userId, req.params.id, parsed.data);
      return sendSuccess(res, { conversation });
    } catch (err) {
      return next(err);
    }
  }

  static async clear(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ConversationsService.clearMessages(req.user!.userId, req.params.id);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ConversationsService.remove(req.user!.userId, req.params.id);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async feedback(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = messageFeedbackSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Score must be -1, 0, or 1.', 400);
      }
      const message = await ConversationsService.setFeedback(
        req.user!.userId,
        req.params.messageId,
        parsed.data.score
      );
      return sendSuccess(res, { message });
    } catch (err) {
      return next(err);
    }
  }
}
