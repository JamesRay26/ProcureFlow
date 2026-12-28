import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import prisma from '@/lib/prisma';
import { hashToken, setCredentialCookies, clearCredentialCookies } from '@/lib/credential-sessions';
import { protectFormRequest, readForm, limitRequest } from '@/lib/request-security';

export async function POST(request: Request) {
  const denied = protectFormRequest(request); if (denied) return denied;
  if (!await limitRequest(request, 'refresh', 120)) return NextResponse.json({ error: 'Try again later' }, { status: 429 });
  const form = await readForm(request);
  const value = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith('session_refresh='))?.slice('session_refresh='.length);
  const failed = () => {
    const response = NextResponse.json({ error: 'Session expired. Please sign in again.' }, { status: 401 });
    clearCredentialCookies(response); return response;
  };
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) return failed();
  const hash = hashToken(value); const now = new Date();
  const session = await prisma.credentialSession.findUnique({ where: { refreshHash: hash } });
  if (!session) {
    const recent = await prisma.credentialSession.findFirst({ where: { previousRefreshHash: hash, previousValidUntil: { gt: now }, revokedAt: null, expiresAt: { gt: now } } });
    // Another tab may be refreshing. Never clear its newly issued cookies.
    if (recent) return NextResponse.json({ error: 'Refresh in progress; retry' }, { status: 409 });
    return failed();
  }
  if (session.revokedAt || session.expiresAt <= now) return failed();
  const nextRefresh = randomBytes(32).toString('base64url');
  const updated = await prisma.credentialSession.updateMany({ where: { id: session.id, refreshHash: hash, revokedAt: null, expiresAt: { gt: now } }, data: {
    refreshHash: hashToken(nextRefresh), previousRefreshHash: hash, previousValidUntil: new Date(Date.now() + 30000),
  } });
  if (updated.count !== 1) return NextResponse.json({ error: 'Refresh in progress; retry' }, { status: 409 });
  const target = String(form.get('returnTo') || '/dashboard');
  const safe = /^\/dashboard(?:[/?]|$)/.test(target) && !target.includes('\\') && !/[\r\n]/.test(target) ? target : '/dashboard';
  const response = NextResponse.json({ redirect: safe }, { headers: { 'Cache-Control': 'no-store' } });
  setCredentialCookies(response, session.userId, session.id, nextRefresh);
  return response;
}
