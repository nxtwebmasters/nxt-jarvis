import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { route } from '../../common/async-route';
import { NotificationsService } from './notifications.service';

export const notificationsRouter = Router();

notificationsRouter.use(authenticateJwt);
notificationsRouter.get('/', route((req) => NotificationsService.list(req.user!.userId)));
notificationsRouter.post('/read-all', route((req) => NotificationsService.markRead(req.user!.userId)));
notificationsRouter.patch('/:id/read', route((req) => NotificationsService.markRead(req.user!.userId, req.params.id)));
notificationsRouter.delete('/read', route((req) => NotificationsService.clear(req.user!.userId)));
