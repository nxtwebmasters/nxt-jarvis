import { Request, Response, NextFunction } from 'express';
import { MemoryCategory } from '@prisma/client';
import { MemoryService } from './memory.service';
import { createMemorySchema, searchMemorySchema, updateMemorySchema } from './memory.types';
import { sendError, sendSuccess } from '../../common/response';

export class MemoryController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const category =
        typeof req.query.category === 'string' ? (req.query.category as MemoryCategory) : undefined;
      const memories = await MemoryService.list(req.user!.userId, category);
      return sendSuccess(res, { memories });
    } catch (err) {
      return next(err);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createMemorySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid memory payload.', 400, parsed.error.flatten());
      }
      const result = await MemoryService.create(req.user!.userId, parsed.data);
      return sendSuccess(res, result, result.deduplicated ? 200 : 201);
    } catch (err) {
      return next(err);
    }
  }

  static async search(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = searchMemorySchema.safeParse(req.query);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Query parameter is required.', 400, parsed.error.flatten());
      }
      const result = await MemoryService.search(
        req.user!.userId,
        parsed.data.query,
        parsed.data.category,
        parsed.data.limit
      );
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = updateMemorySchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid update payload.', 400, parsed.error.flatten());
      }
      const memory = await MemoryService.update(req.user!.userId, req.params.id, parsed.data);
      return sendSuccess(res, { memory });
    } catch (err) {
      return next(err);
    }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await MemoryService.remove(req.user!.userId, req.params.id);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }
}
