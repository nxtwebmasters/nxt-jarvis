import http from 'http';
import { WebSocketServer } from 'ws';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './infrastructure/logger/logger';
import { prisma } from './infrastructure/database/prisma';
import { SchedulerService } from './modules/scheduler/scheduler.service';

const app = createApp();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() }));
});

server.listen(env.PORT, () => {
  logger.info(`Jarvis backend listening on port ${env.PORT}`, { env: env.NODE_ENV });
  SchedulerService.start();
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  SchedulerService.stop();
  wss.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
