import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { IntegrationsController } from './integrations.controller';

export const integrationsRouter = Router();

integrationsRouter.use(authenticateJwt);

integrationsRouter.get('/leaddesk/status', IntegrationsController.leadDeskStatus);
integrationsRouter.put('/leaddesk/config', IntegrationsController.configureLeadDesk);
integrationsRouter.get('/leaddesk/overview', IntegrationsController.overview);
integrationsRouter.get('/leaddesk/tasks', IntegrationsController.listTasks);
integrationsRouter.post('/leaddesk/tasks', IntegrationsController.createTask);
integrationsRouter.patch('/leaddesk/tasks/:id', IntegrationsController.updateTask);
integrationsRouter.get('/leaddesk/followups', IntegrationsController.listFollowUps);
integrationsRouter.post('/leaddesk/followups', IntegrationsController.createFollowUp);
