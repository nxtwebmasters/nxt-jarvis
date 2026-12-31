import { Router } from 'express';
import { AuthController } from './auth.controller';
import { authenticateJwt } from '../../common/middleware/auth.middleware';

export const authRouter = Router();

authRouter.post('/register', AuthController.register);
authRouter.post('/login', AuthController.login);
authRouter.post('/refresh', AuthController.refresh);
authRouter.post('/logout', AuthController.logout);
authRouter.get('/me', authenticateJwt, AuthController.me);
