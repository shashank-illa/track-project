import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export type UserRole = 'ADMIN' | 'DEV' | 'QA';

export interface AccessTokenPayload {
  userId: number;
  email: string;
  role: UserRole;
}

function getSecret(envKey: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const val = process.env[envKey];
  if (!val || val.length < 16) {
    throw new Error(`${envKey} must be set (min 16 chars) in server/.env`);
  }
  return val;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, getSecret('JWT_ACCESS_SECRET'), {
    algorithm: 'HS256',
    expiresIn: '15m',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, getSecret('JWT_ACCESS_SECRET'), {
    algorithms: ['HS256'],
  }) as jwt.JwtPayload & AccessTokenPayload;

  if (typeof decoded.userId !== 'number' || !decoded.email || !decoded.role) {
    throw new Error('Invalid access token payload');
  }

  return {
    userId: decoded.userId,
    email: decoded.email,
    role: decoded.role,
  };
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}