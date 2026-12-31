import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { PlannerController } from './planner.controller';

export const plannerRouter = Router();

plannerRouter.use(authenticateJwt);

plannerRouter.get('/morning-briefing', PlannerController.morningBriefing);
plannerRouter.post('/propose', PlannerController.proposeSchedule);
plannerRouter.post('/proposals/:id/approve', PlannerController.approveSchedule);
plannerRouter.post('/proposals/:id/reject', PlannerController.rejectSchedule);
plannerRouter.get('/evening-review', PlannerController.eveningReview);
plannerRouter.get('/weekly-review', PlannerController.weeklyReview);
