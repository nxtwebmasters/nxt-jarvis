import { Request, Response, NextFunction } from 'express';
import { LeadDeskAuth } from '../../integrations/leaddesk/leaddesk.auth';
import { checkLeadDeskHealth } from '../../integrations/leaddesk/leaddesk.health';
import {
  createLeadDeskFollowUpSchema,
  createLeadDeskTaskSchema,
  leadDeskConfigSchema,
  updateLeadDeskTaskSchema,
} from '../../integrations/leaddesk/leaddesk.schemas';
import { LeadDeskService } from '../../integrations/leaddesk/leaddesk.service';
import { sendError, sendSuccess } from '../../common/response';

export class IntegrationsController {
  static async leadDeskStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const status = await checkLeadDeskHealth(req.user!.userId);
      return sendSuccess(res, status);
    } catch (err) {
      return next(err);
    }
  }

  static async configureLeadDesk(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = leadDeskConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid LeadDesk configuration.', 400, parsed.error.flatten());
      }
      await LeadDeskAuth.saveConfig(req.user!.userId, parsed.data);
      const status = await checkLeadDeskHealth(req.user!.userId);
      return sendSuccess(res, status);
    } catch (err) {
      return next(err);
    }
  }

  static async overview(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await LeadDeskService.getOverview(req.user!.userId);
      return sendSuccess(res, data);
    } catch (err) {
      return next(err);
    }
  }

  static async listTasks(req: Request, res: Response, next: NextFunction) {
    try {
      const tasks = await LeadDeskService.listTasks(req.user!.userId, {
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      });
      return sendSuccess(res, { tasks });
    } catch (err) {
      return next(err);
    }
  }

  static async createTask(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createLeadDeskTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid task payload.', 400, parsed.error.flatten());
      }
      const task = await LeadDeskService.createTask(req.user!.userId, parsed.data);
      return sendSuccess(res, { task }, 201);
    } catch (err) {
      return next(err);
    }
  }

  static async updateTask(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = updateLeadDeskTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid update payload.', 400, parsed.error.flatten());
      }
      const task = await LeadDeskService.updateTask(req.user!.userId, req.params.id, parsed.data);
      return sendSuccess(res, { task });
    } catch (err) {
      return next(err);
    }
  }

  static async listFollowUps(req: Request, res: Response, next: NextFunction) {
    try {
      const followUps = await LeadDeskService.listFollowUps(req.user!.userId);
      return sendSuccess(res, { followUps });
    } catch (err) {
      return next(err);
    }
  }

  static async createFollowUp(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = createLeadDeskFollowUpSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid follow-up payload.', 400, parsed.error.flatten());
      }
      const followUp = await LeadDeskService.createFollowUp(req.user!.userId, parsed.data);
      return sendSuccess(res, { followUp }, 201);
    } catch (err) {
      return next(err);
    }
  }
}
