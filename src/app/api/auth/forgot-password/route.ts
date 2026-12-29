import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashToken } from '@/lib/credential-sessions';
import { protectFormRequest, readForm, limitRequest, rateLimit, publicOrigin } from '@/lib/request-security';
import { mailConfigured, sendTransactionalMail } from '@/lib/mail';

export async function POST(request: Request) {
  const denied = protectFormRequest(request); if (denied) return denied;
  if (!mailConfigured()) return NextResponse.json({ error: 'Recovery email is unavailable. Contact your administrator.' }, { status: 503 });
  if (!await limitRequest(request, 'forgot-password', 15)) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const form = await readForm(request);
  const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(form.get('email'));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  if (!await rateLimit(`reset:${parsed.data}`, Date.now(), 3)) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const response = NextResponse.json({ message: 'If an account exists, a password-reset link will be emailed. Check your inbox and spam folder.' });
  const user = await prisma.user.findUnique({ where: { email: parsed.data } });
  if (!user) return response;
  const token = randomBytes(32).toString('base64url');
  const record = await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3600000) } });
  const url = new URL('/auth/reset-password', publicOrigin(request)); url.searchParams.set('token', token);
  try {
    await sendTransactionalMail(user.email, 'Reset your ProcureFlow password', `A password reset was requested for your ProcureFlow account.\n\n${url}\n\nThis single-use link expires in one hour. If you did not request it, ignore this message. Never share this link.`);
  } catch (error) {
    await prisma.passwordResetToken.deleteMany({ where: { id: record.id } });
    console.error('Password-reset email failed', error instanceof Error ? error.name : 'UnknownError');
    // Keep the public response identical for existing and nonexistent accounts.
  }
  return response;
}
