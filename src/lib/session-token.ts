import { createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_MAX_AGE = 15 * 60;
export const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;
export const ACCESS_COOKIE = 'session_user';
export const REFRESH_COOKIE = 'session_refresh';

function secret() {
  const value = process.env.NEXTAUTH_SECRET;
  if (!value || value.length < 32) throw new Error('NEXTAUTH_SECRET must contain at least 32 characters');
  return value;
}
export interface AccessClaims { sub: string; sid: string; exp: number }
export function createSessionToken(userId: string, sessionId: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, sid: sessionId, exp: Math.floor(now / 1000) + SESSION_MAX_AGE })).toString('base64url');
  return `${payload}.${createHmac('sha256', secret()).update(payload).digest('base64url')}`;
}
export function verifyAccessToken(token: string | undefined, now = Date.now()): AccessClaims | null {
  if (!token || token.length > 2048) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const expected = createHmac('sha256', secret()).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof claims !== 'object' || claims === null || !('sub' in claims) || !('sid' in claims) || !('exp' in claims)) return null;
    return typeof claims.sub === 'string' && typeof claims.sid === 'string' && typeof claims.exp === 'number' && claims.exp > now / 1000
      ? { sub: claims.sub, sid: claims.sid, exp: claims.exp } : null;
  } catch { return null; }
}
export function verifySessionToken(token: string | undefined, now = Date.now()) {
  return verifyAccessToken(token, now)?.sub || null;
}
export const sessionCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const,
  path: '/', maxAge: SESSION_MAX_AGE,
};
