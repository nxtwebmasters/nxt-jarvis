import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { parseBody, route } from '../../common/async-route';
import { SchedulerService, createJobSchema, updateJobSchema } from './scheduler.service';

export const schedulerRouter = Router();

schedulerRouter.use(authenticateJwt);
schedulerRouter.get('/', route(async (req) => ({ jobs: await SchedulerService.listJobs(req.user!.userId) })));
schedulerRouter.post(
  '/',
  route(async (req) => ({ job: await SchedulerService.createJob(req.user!.userId, parseBody(createJobSchema, req.body)) }), 201)
);
schedulerRouter.patch(
  '/:id',
  route(async (req) => ({
    job: await SchedulerService.updateJob(req.user!.userId, req.params.id, parseBody(updateJobSchema, req.body)),
  }))
);
schedulerRouter.post('/:id/run', route((req) => SchedulerService.runNow(req.user!.userId, req.params.id)));
schedulerRouter.delete('/:id', route((req) => SchedulerService.deleteJob(req.user!.userId, req.params.id)));
