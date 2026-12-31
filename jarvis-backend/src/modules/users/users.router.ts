import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { parseBody, route } from '../../common/async-route';
import { SchedulerService } from '../scheduler/scheduler.service';
import { UsersService, updateSettingsSchema } from './users.service';

export const usersRouter = Router();

usersRouter.use(authenticateJwt);
usersRouter.get('/me/settings', route((req) => UsersService.getSettings(req.user!.userId)));
usersRouter.patch(
  '/me/settings',
  route(async (req) => {
    const input = parseBody(updateSettingsSchema, req.body);
    const settings = await UsersService.updateSettings(req.user!.userId, input);
    if (input.timezone) await SchedulerService.rescheduleAll(req.user!.userId, settings.timezone);
    return settings;
  })
);
