import { Router } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { parseBody, route } from '../../common/async-route';
import { approvedBlocksSchema } from '../planner/planner.service';
import { ApprovalsService } from './approvals.service';

export const approvalsRouter = Router();

approvalsRouter.use(authenticateJwt);
approvalsRouter.get('/', route(async (req) => ({ approvals: await ApprovalsService.listPending(req.user!.userId) })));
approvalsRouter.post(
  '/:id/approve',
  route((req) => {
    const { blocks } = parseBody(z.object({ blocks: approvedBlocksSchema }), req.body);
    return ApprovalsService.approve(req.user!.userId, req.params.id, blocks);
  })
);
approvalsRouter.post('/:id/reject', route((req) => ApprovalsService.reject(req.user!.userId, req.params.id)));
