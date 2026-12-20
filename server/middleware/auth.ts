import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.ts';
import { db, type UserRecord } from '../config/database.ts';

export const AUTH_COOKIE_NAME = 'notespace_token';

const allowedOriginSet = new Set(env.allowedOrigins);

export function isAllowedOrigin(origin: string | undefined, req?: Request): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (allowedOriginSet.has(parsed.origin)) {
    return true;
  }
  if (req) {
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    if (host && parsed.host === host) {
      return true;
    }
  }
  return false;
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}

export function signAuthToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: '7d' });
}

export function setAuthCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
  });
}

export function verifyCsrfForMutations(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const authHeader = req.headers.authorization;
  const hasBearerToken =
    typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ');
  const origin = req.headers.origin;

  if (hasCustomHeader || hasBearerToken) {
    if (!origin || isAllowedOrigin(origin, req)) {
      return next();
    }
    return res.status(403).json({ error: 'Cross-site request validation failed.' });
  }
  if (origin && isAllowedOrigin(origin, req)) {
    return next();
  }
  return res.status(403).json({ error: 'Cross-site request validation failed.' });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    const token = bearerToken || (typeof cookieToken === 'string' ? cookieToken : '');
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const payload = jwt.verify(token, env.jwtSecret) as { sub?: string };
    if (!payload?.sub) {
      return res.status(401).json({ error: 'Invalid authentication session.' });
    }
    const user = await db.users.findById(payload.sub);
    if (!user) {
      clearAuthCookie(req, res);
      return res.status(401).json({ error: 'User account not found.' });
    }
    req.user = user;
    return next();
  } catch {
    clearAuthCookie(req, res);
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}
