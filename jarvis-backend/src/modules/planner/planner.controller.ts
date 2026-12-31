import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PlannerService, approvedBlocksSchema } from './planner.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { sendError, sendSuccess } from '../../common/response';

const proposeSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scope: z.enum(['all', 'personal', 'work']).optional(),
});

export class PlannerController {
  static async morningBriefing(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await PlannerService.getMorningBriefing(req.user!.userId);
      return sendSuccess(res, data);
    } catch (err) {
      return next(err);
    }
  }

  static async proposeSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = proposeSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Date must be YYYY-MM-DD.', 400);
      }
      const proposal = await PlannerService.proposeDailySchedule(req.user!.userId, parsed.data.date, parsed.data.scope);
      return sendSuccess(res, proposal, 201);
    } catch (err) {
      return next(err);
    }
  }

  static async approveSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ApprovalsService.approve(
        req.user!.userId,
        req.params.id,
        approvedBlocksSchema.parse(req.body?.blocks)
      );
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async rejectSchedule(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ApprovalsService.reject(req.user!.userId, req.params.id);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async eveningReview(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await PlannerService.getEveningReview(req.user!.userId);
      return sendSuccess(res, data);
    } catch (err) {
      return next(err);
    }
  }

  static async weeklyReview(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await PlannerService.getWeeklyReview(req.user!.userId);
      return sendSuccess(res, data);
    } catch (err) {
      return next(err);
    }
  }
}
