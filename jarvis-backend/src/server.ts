import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './infrastructure/logger/logger';
import { prisma } from './infrastructure/database/prisma';
import { SchedulerService } from './modules/scheduler/scheduler.service';
import { attachWakeGateway } from './modules/assistant/wake.gateway';

const app = createApp();
const server = http.createServer(app);
const wss = attachWakeGateway(server);

server.listen(env.PORT, () => {
  logger.info(`Jarvis backend listening on port ${env.PORT}`, { env: env.NODE_ENV });
  SchedulerService.start();
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  SchedulerService.stop();
  for (const client of wss.clients) client.terminate();
  wss.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
