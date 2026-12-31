import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { SafeFilesystemAdapter } from './filesystem.adapter';
import { BrowserAutomationAdapter } from './browser.adapter';
import { sendError, sendSuccess } from '../../common/response';

const browserExtractSchema = z.object({ url: z.string().url() });

export const automationRouter = Router();

automationRouter.use(authenticateJwt);

automationRouter.get('/files', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dir = typeof req.query.path === 'string' ? req.query.path : '.';
    const entries = await SafeFilesystemAdapter.listDirectory(dir);
    return sendSuccess(res, { path: dir, entries });
  } catch (err) {
    return next(err);
  }
});

automationRouter.post('/browser/extract', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = browserExtractSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Valid URL is required.', 400);
    }
    const result = await BrowserAutomationAdapter.extractPageSummary(parsed.data.url);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});
