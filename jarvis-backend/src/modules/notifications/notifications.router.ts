import { Router, Request, Response, NextFunction } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { NotificationsService } from './notifications.service';
import { sendSuccess } from '../../common/response';

export const notificationsRouter = Router();

notificationsRouter.use(authenticateJwt);

notificationsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const notifications = await NotificationsService.list(req.user!.userId);
    return sendSuccess(res, { notifications });
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.patch('/:id/read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await NotificationsService.markRead(req.user!.userId, req.params.id);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});
