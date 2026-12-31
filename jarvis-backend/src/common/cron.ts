import cronParser from 'cron-parser';
import { AppError } from './errors/app-error';

export function nextRun(cronExpr: string, timezone: string, after = new Date()): Date {
  if (cronExpr.trim().split(/\s+/).length !== 5) {
    throw new AppError('VALIDATION_ERROR', 'The schedule must have five parts, for example "0 8 * * 1-5".', 400);
  }
  try {
    return cronParser.parseExpression(cronExpr, { currentDate: after, tz: timezone }).next().toDate();
  } catch {
    throw new AppError('VALIDATION_ERROR', `"${cronExpr}" is not a valid schedule.`, 400);
  }
}
