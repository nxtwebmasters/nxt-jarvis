import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/app-error';
import { sendError } from '../response';
import { logger } from '../../infrastructure/logger/logger';
import { env } from '../../config/env';

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    sendError(res, err.code, err.message, err.statusCode, err.details);
    return;
  }

  logger.error('Unhandled error', {
    method: req.method,
    path: req.path,
    error: err.message,
  });

  sendError(
    res,
    'INTERNAL_SERVER_ERROR',
    env.NODE_ENV === 'production' ? 'An unexpected error occurred.' : err.message,
    500
  );
}
