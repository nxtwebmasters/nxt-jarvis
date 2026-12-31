import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { ConversationsController } from './conversations.controller';

export const conversationsRouter = Router();

conversationsRouter.use(authenticateJwt);

conversationsRouter.get('/', ConversationsController.list);
conversationsRouter.post('/', ConversationsController.create);
conversationsRouter.get('/:id', ConversationsController.getById);
conversationsRouter.patch('/:id', ConversationsController.update);
conversationsRouter.post('/:id/clear', ConversationsController.clear);
conversationsRouter.delete('/:id', ConversationsController.remove);
conversationsRouter.post('/messages/:messageId/feedback', ConversationsController.feedback);
