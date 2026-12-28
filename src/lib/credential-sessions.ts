import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import prisma from './prisma';
import { ACCESS_COOKIE, REFRESH_COOKIE, REFRESH_MAX_AGE, createSessionToken, sessionCookieOptions, verifyAccessToken } from './session-token';

export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
export function setCredentialCookies(response: NextResponse, userId: string, sessionId: string, refresh: string) {
  response.cookies.set(ACCESS_COOKIE, createSessionToken(userId, sessionId), sessionCookieOptions);
  response.cookies.set(REFRESH_COOKIE, refresh, { ...sessionCookieOptions, maxAge: REFRESH_MAX_AGE });
  response.cookies.delete('session_org');
}
export async function issueCredentialSession(response: NextResponse, userId: string) {
  const refresh = randomBytes(32).toString('base64url');
  const session = await prisma.credentialSession.create({ data: { userId, refreshHash: hashToken(refresh), expiresAt: new Date(Date.now() + REFRESH_MAX_AGE * 1000) } });
  setCredentialCookies(response, userId, session.id, refresh);
}
export function clearCredentialCookies(response: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, 'session_org']) response.cookies.set(name, '', { ...sessionCookieOptions, maxAge: 0 });
}
export async function revokeCredentialSession(access?: string, refresh?: string) {
  const claims = verifyAccessToken(access);
  const refreshHash = refresh ? hashToken(refresh) : undefined;
  if (!claims && !refreshHash) return;
  await prisma.credentialSession.updateMany({ where: { OR: [
    ...(claims ? [{ id: claims.sid, userId: claims.sub }] : []),
    ...(refreshHash ? [{ refreshHash }, { previousRefreshHash: refreshHash }] : []),
  ], revokedAt: null }, data: { revokedAt: new Date() } });
}
