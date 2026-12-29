import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';
import prisma from '../lib/prisma';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { issueCredentialSession, hashToken, revokeCredentialSession } from '../lib/credential-sessions';
import { verifyAccessToken } from '../lib/session-token';
import { POST as login } from '../app/api/auth/login/route';
import { POST as refresh } from '../app/api/auth/refresh/route';
import { POST as forgot } from '../app/api/auth/forgot-password/route';
import { POST as reset } from '../app/api/auth/reset-password/route';
import { rateLimit, readForm } from '../lib/request-security';

const mailbox = vi.hoisted(() => ({ messages: [] as { to: string; text: string }[] }));
vi.mock('@/lib/mail', () => ({ mailConfigured: () => true, sendTransactionalMail: async (to: string, subject: string, text: string) => { mailbox.messages.push({ to, text }); } }));

const base = 'http://localhost:3001';
function request(path: string, data: Record<string, string>, cookie?: string) {
  return new Request(base + path, { method: 'POST', headers: { origin: base, ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(data) });
}
describe('Production identity lifecycle on PostgreSQL', () => {
  let id: string; let email: string;
  beforeAll(async () => {
    process.env.NEXTAUTH_URL = base;
    const user = await prisma.user.create({ data: { email: 'security-lifecycle@example.test', name: 'Lifecycle test', role: 'WAREHOUSE_STAFF', passwordHash: await bcrypt.hash('original-password-123', 12) } });
    id = user.id; email = user.email;
  });
  async function session() {
    const response = NextResponse.json({}); await issueCredentialSession(response, id);
    return { access: response.cookies.get('session_user')!.value, refresh: response.cookies.get('session_refresh')!.value };
  }
  it('stores only a hashed refresh token and a 15-minute access token', async () => {
    const tokens = await session(); const claims = verifyAccessToken(tokens.access)!;
    const stored = await prisma.credentialSession.findUniqueOrThrow({ where: { id: claims.sid } });
    expect(claims.sub).toBe(id); expect(claims.exp - Date.now() / 1000).toBeLessThanOrEqual(900);
    expect(stored.refreshHash).toBe(hashToken(tokens.refresh)); expect(stored.refreshHash).not.toBe(tokens.refresh);
  });
  it('rotates refresh tokens, declines old-token replay, and prevents open redirects', async () => {
    const tokens = await session();
    const response = await refresh(request('/api/auth/refresh', { returnTo: '//attacker.test' }, `session_refresh=${tokens.refresh}`));
    expect(response.status).toBe(200); expect((await response.json()).redirect).toBe('/dashboard');
    expect(response.cookies.get('session_refresh')!.value).not.toBe(tokens.refresh);
    const replay = await refresh(request('/api/auth/refresh', {}, `session_refresh=${tokens.refresh}`));
    expect(replay.status).toBe(409);
    await prisma.credentialSession.updateMany({ where: { userId: id }, data: { previousValidUntil: new Date(0) } });
    expect((await refresh(request('/api/auth/refresh', {}, `session_refresh=${tokens.refresh}`))).status).toBe(401);
  });
  it('revokes a copied refresh/access session on logout', async () => {
    const tokens = await session(); const sid = verifyAccessToken(tokens.access)!.sid;
    await revokeCredentialSession(tokens.access, tokens.refresh);
    expect((await prisma.credentialSession.findUniqueOrThrow({ where: { id: sid } })).revokedAt).not.toBeNull();
    expect((await refresh(request('/api/auth/refresh', {}, `session_refresh=${tokens.refresh}`))).status).toBe(401);
  });
  it('does not reveal whether a recovery account exists', async () => {
    const existing = await forgot(request('/api/auth/forgot-password', { email }));
    const missing = await forgot(request('/api/auth/forgot-password', { email: 'missing-lifecycle@example.test' }));
    expect(existing.status).toBe(200); expect(await existing.json()).toEqual(await missing.json());
    expect(mailbox.messages).toHaveLength(1);
  });
  it('resets once, changes the hash, invalidates all sessions and OAuth auth version', async () => {
    const tokens = await session();
    const url = mailbox.messages[0].text.match(/http:\/\/[^\s]+/)![0]; const token = new URL(url).searchParams.get('token')!;
    const before = await prisma.user.findUniqueOrThrow({ where: { id } });
    const data = { token, password: 'new-reset-password-123', confirmPassword: 'new-reset-password-123' };
    const response = await reset(request('/api/auth/reset-password', data));
    expect(response.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(await bcrypt.compare(data.password, after.passwordHash)).toBe(true); expect(after.authVersion).toBe(before.authVersion + 1);
    expect(await prisma.credentialSession.count({ where: { userId: id, revokedAt: null } })).toBe(0);
    expect((await refresh(request('/api/auth/refresh', {}, `session_refresh=${tokens.refresh}`))).status).toBe(401);
    expect((await reset(request('/api/auth/reset-password', data))).status).toBe(400);
  });
  it('rejects expired reset tokens and mismatched passwords', async () => {
    const token = randomBytes(32).toString('base64url');
    await prisma.passwordResetToken.create({ data: { userId: id, tokenHash: hashToken(token), expiresAt: new Date(0) } });
    expect((await reset(request('/api/auth/reset-password', { token, password: 'valid-password-123', confirmPassword: 'valid-password-123' }))).status).toBe(400);
    expect((await reset(request('/api/auth/reset-password', { token, password: 'valid-password-123', confirmPassword: 'different-password-123' }))).status).toBe(400);
  });
  it('atomically rate-limits concurrent attempts across instances', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => rateLimit('concurrent-security-test', Date.now(), 10)));
    expect(results.filter(Boolean)).toHaveLength(10);
  });
  it('counts only failed sign-ins, so switching accounts cannot lock anyone out', async () => {
    const attempt = async (password: string) => (await login(request('/api/auth/login', { email: 'staff@procureflow.com', password }))).headers.get('location')!;
    for (let i = 0; i < 15; i++) expect(await attempt('password123')).toContain('/dashboard');
    for (let i = 0; i < 10; i++) expect(await attempt('wrong-password')).toContain('invalid_credentials');
    expect(await attempt('password123')).toContain('rate_limited');
  }, 60000);
  it('bounds streamed form payloads even without Content-Length', async () => {
    await expect(readForm(request('/api/auth/login', { email: 'x'.repeat(17000) }))).rejects.toThrow('16 KiB');
  });
});
