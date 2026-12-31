import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { SchedulerService } from './scheduler.service';
import { sendError, sendSuccess } from '../../common/response';

const createJobSchema = z.object({
  name: z.string().min(1),
  jobType: z.enum(['MORNING_BRIEFING', 'EVENING_REVIEW', 'DEADLINE_MONITOR', 'WEEKLY_REPORT']),
  cronExpr: z.string().optional(),
  runAt: z.string().datetime().optional(),
});

export const schedulerRouter = Router();

schedulerRouter.use(authenticateJwt);

schedulerRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const jobs = await SchedulerService.listJobs(req.user!.userId);
    return sendSuccess(res, { jobs });
  } catch (err) {
    return next(err);
  }
});

schedulerRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createJobSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid scheduled job payload.', 400, parsed.error.flatten());
    }
    const job = await SchedulerService.createJob(req.user!.userId, parsed.data);
    return sendSuccess(res, { job }, 201);
  } catch (err) {
    return next(err);
  }
});
