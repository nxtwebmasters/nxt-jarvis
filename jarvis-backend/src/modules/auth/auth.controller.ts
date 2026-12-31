import { Request, Response, NextFunction } from 'express';
import { AuthService } from './auth.service';
import { loginSchema, refreshSchema, registerSchema } from './auth.types';
import { sendError, sendSuccess } from '../../common/response';

export class AuthController {
  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid registration payload.', 400, parsed.error.flatten());
      }
      const result = await AuthService.register(parsed.data);
      return sendSuccess(res, result, 201);
    } catch (err) {
      return next(err);
    }
  }

  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid login payload.', 400, parsed.error.flatten());
      }
      const result = await AuthService.login(parsed.data);
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = refreshSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Refresh token is required.', 400);
      }
      const tokens = await AuthService.refresh(parsed.data.refreshToken);
      return sendSuccess(res, tokens);
    } catch (err) {
      return next(err);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = refreshSchema.safeParse(req.body);
      if (parsed.success) {
        await AuthService.logout(parsed.data.refreshToken);
      }
      return sendSuccess(res, { loggedOut: true });
    } catch (err) {
      return next(err);
    }
  }

  static async me(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await AuthService.getProfile(req.user!.userId);
      return sendSuccess(res, { user });
    } catch (err) {
      return next(err);
    }
  }
}
