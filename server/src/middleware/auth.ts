import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { projectMembers, users } from '../db/schema.js';
import { verifyAccessToken, type UserRole } from '../utils/jwt.js';
import { AppError } from './errorHandler.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: number;
        email: string;
        role: UserRole;
      };
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[ACCESS_COOKIE] as string | undefined;
    if (!token) {
      return next(new AppError('Authentication required', 401));
    }

    const payload = verifyAccessToken(token);
    const [user] = await db
      .select({ id: users.id, email: users.email, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);

    if (!user || !user.isActive) {
      return next(new AppError('Account is inactive or not found', 401));
    }

    req.auth = { userId: user.id, email: user.email, role: user.role };
    next();
  } catch {
    next(new AppError('Invalid or expired access token', 401));
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError('Authentication required', 401));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(new AppError('Forbidden', 403));
    }
    next();
  };
}

export async function requireProjectAccess(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.auth) {
      return next(new AppError('Authentication required', 401));
    }
    if (req.auth.role === 'ADMIN') {
      return next();
    }

    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return next(new AppError('Invalid projectId', 400));
    }

    const [membership] = await db
      .select({ id: projectMembers.id })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, req.auth.userId)
        )
      )
      .limit(1);

    if (!membership) {
      return next(new AppError('Forbidden: not assigned to this project', 403));
    }

    next();
  } catch (err) {
    next(err);
  }
}