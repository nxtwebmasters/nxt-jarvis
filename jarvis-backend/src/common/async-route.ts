import { NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { AppError } from './errors/app-error';
import { sendSuccess } from './response';

/** Sends the handler's return value as a success response and forwards errors to the error middleware. */
export function route(handler: (req: Request, res: Response) => Promise<unknown>, statusCode = 200): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res)
      .then((data) => sendSuccess(res, data, statusCode))
      .catch(next);
  };
}

export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new AppError('VALIDATION_ERROR', `${first.path.join('.') || 'Request'}: ${first.message}`, 400, parsed.error.flatten());
  }
  return parsed.data;
}
