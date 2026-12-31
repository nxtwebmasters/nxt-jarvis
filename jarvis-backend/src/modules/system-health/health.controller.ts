import { Request, Response, NextFunction } from 'express';
import { HealthService } from './health.service';
import { sendSuccess } from '../../common/response';

export class HealthController {
  static async getHealth(_req: Request, res: Response, next: NextFunction) {
    try {
      const report = await HealthService.getHealth();
      return sendSuccess(res, report, 200);
    } catch (err) {
      return next(err);
    }
  }

  static liveness(_req: Request, res: Response) {
    return sendSuccess(res, {
      status: 'alive',
      service: 'jarvis-backend',
      timestamp: new Date().toISOString(),
    });
  }
}
