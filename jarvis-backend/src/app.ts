import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { sendError } from './common/response';
import { errorHandler } from './common/middleware/error.middleware';
import { authRouter } from './modules/auth/auth.router';
import { healthRouter } from './modules/system-health/health.router';
import { modelsRouter } from './modules/models/models.router';
import { conversationsRouter } from './modules/conversations/conversations.router';
import { assistantRouter } from './modules/assistant/assistant.router';
import { memoryRouter } from './modules/memory/memory.router';
import { integrationsRouter } from './modules/integrations/integrations.router';
import { plannerRouter } from './modules/planner/planner.router';
import { agentsRouter } from './modules/orchestration/agents.router';
import { automationRouter } from './modules/automation/automation.router';
import { notificationsRouter } from './modules/notifications/notifications.router';
import { schedulerRouter } from './modules/scheduler/scheduler.router';
import { personalRouter } from './modules/personal/personal.router';
import { usersRouter } from './modules/users/users.router';
import { approvalsRouter } from './modules/approvals/approvals.router';

export function createApp(): Application {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // API v1 Routes
  app.use('/api/v1/system/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/models', modelsRouter);
  app.use('/api/v1/conversations', conversationsRouter);
  app.use('/api/v1/assistant', assistantRouter);
  app.use('/api/v1/memory', memoryRouter);
  app.use('/api/v1/integrations', integrationsRouter);
  app.use('/api/v1/planner', plannerRouter);
  app.use('/api/v1/personal', personalRouter);
  app.use('/api/v1/agents', agentsRouter);
  app.use('/api/v1/automation', automationRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/scheduler', schedulerRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/approvals', approvalsRouter);

  // 404 Handler
  app.use((req: Request, res: Response) => {
    sendError(res, 'NOT_FOUND', `Route ${req.method} ${req.path} not found.`, 404);
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
}
