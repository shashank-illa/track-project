import { Router, type Response } from 'express';
import { z } from 'zod';
import { and, eq, gt, isNull } from 'drizzle-orm';
import rateLimit from 'express-rate-limit';
import { db } from '../db/index.js';
import { refreshTokens, users } from '../db/schema.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from '../utils/jwt.js';
import { ACCESS_COOKIE, REFRESH_COOKIE, requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const authRouter = Router();

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ACCESS_TTL_MS = 15 * 60 * 1000;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again later.' },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const isProd = process.env.NODE_ENV === 'production';

  res.cookie(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: ACCESS_TTL_MS,
    path: '/',
  });

  res.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: REFRESH_TTL_MS,
    path: '/api/auth',
  });
}

function clearAuthCookies(res: Response) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/' });
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api/auth',
  });
}

async function issueSession(res: Response, user: { id: number; email: string; role: 'ADMIN' | 'DEV' | 'QA' }) {
  const accessToken = signAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  const rawRefresh = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawRefresh);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash,
    expiresAt,
  });

  setAuthCookies(res, accessToken, rawRefresh);
}

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const normalizedEmail = parsed.email.trim().toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user || !user.isActive) {
      throw new AppError('Invalid email or password', 401);
    }

    const ok = await verifyPassword(parsed.password, user.passwordHash);
    if (!ok) {
      throw new AppError('Invalid email or password', 401);
    }

    await issueSession(res, user);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!rawRefresh) {
      throw new AppError('Refresh token missing', 401);
    }

    const tokenHash = hashRefreshToken(rawRefresh);
    const now = new Date();

    const [existing] = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now)
        )
      )
      .limit(1);

    if (!existing) {
      clearAuthCookies(res);
      throw new AppError('Invalid or expired refresh token', 401);
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, existing.userId))
      .limit(1);

    if (!user || !user.isActive) {
      clearAuthCookies(res);
      throw new AppError('Account inactive', 401);
    }

    // Rotate: revoke old refresh token and issue a fresh one
    await db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(eq(refreshTokens.id, existing.id));

    await issueSession(res, user);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (rawRefresh) {
      const tokenHash = hashRefreshToken(rawRefresh);
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)));
    }
    clearAuthCookies(res);
    res.json({ message: 'Logged out' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!user) {
      throw new AppError('User not found', 404);
    }

    const valid = await verifyPassword(parsed.currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400);
    }

    const nextHash = await hashPassword(parsed.newPassword);
    await db
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    // Revoke existing refresh tokens after password change
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt)));

    clearAuthCookies(res);
    res.json({ message: 'Password updated. Please sign in again.' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!user) {
      throw new AppError('User not found', 404);
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
});