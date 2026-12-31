import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { prisma } from '../../infrastructure/database/prisma';
import { env } from '../../config/env';
import { AppError } from '../../common/errors/app-error';
import { LoginInput, RegisterInput } from './auth.types';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(userId: string, email: string): string {
  const options: SignOptions = { expiresIn: env.JWT_ACCESS_EXPIRY as SignOptions['expiresIn'] };
  return jwt.sign({ userId, email }, env.JWT_ACCESS_SECRET, options);
}

function signRefreshToken(userId: string, email: string): string {
  const options: SignOptions = {
    expiresIn: env.JWT_REFRESH_EXPIRY as SignOptions['expiresIn'],
    // Makes tokens issued in the same second different.
    jwtid: crypto.randomUUID(),
  };
  return jwt.sign({ userId, email }, env.JWT_REFRESH_SECRET, options);
}

export class AuthService {
  static async register(input: RegisterInput) {
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      throw new AppError('CONFLICT', 'An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        displayName: input.displayName,
        timezone: input.timezone,
        preferences: { create: {} },
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        timezone: true,
        createdAt: true,
      },
    });

    const tokens = await this.issueTokens(user.id, user.email);
    return { user, ...tokens };
  }

  static async login(input: LoginInput) {
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!user || !user.isActive) {
      throw new AppError('UNAUTHORIZED', 'Invalid email or password.', 401);
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError('UNAUTHORIZED', 'Invalid email or password.', 401);
    }

    const tokens = await this.issueTokens(user.id, user.email);
    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        timezone: user.timezone,
      },
      ...tokens,
    };
  }

  static async refresh(rawRefreshToken: string) {
    let payload: { userId: string; email: string };
    try {
      payload = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as { userId: string; email: string };
    } catch {
      throw new AppError('TOKEN_EXPIRED', 'Refresh token is invalid or expired.', 401);
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new AppError('TOKEN_EXPIRED', 'Refresh token has been revoked or expired.', 401);
    }

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(payload.userId, payload.email);
  }

  static async logout(rawRefreshToken: string) {
    const tokenHash = hashToken(rawRefreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  static async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        timezone: true,
        isActive: true,
        createdAt: true,
        preferences: true,
      },
    });
    if (!user) {
      throw new AppError('NOT_FOUND', 'User not found.', 404);
    }
    return user;
  }

  private static async issueTokens(userId: string, email: string) {
    const accessToken = signAccessToken(userId, email);
    const refreshToken = signRefreshToken(userId, email);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(refreshToken),
        userId,
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }
}
