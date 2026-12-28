import { NextResponse } from 'next/server';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { registrationSchema } from '@/lib/validations';
import { hashToken, clearCredentialCookies } from '@/lib/credential-sessions';
import { protectFormRequest, readForm, limitRequest } from '@/lib/request-security';

const schema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: registrationSchema.shape.password, confirmPassword: z.string() }).refine(value => value.password === value.confirmPassword, 'Passwords do not match');
export async function POST(request: Request) {
  const denied = protectFormRequest(request); if (denied) return denied;
  if (!await limitRequest(request, 'reset-password', 15)) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const parsed = schema.safeParse(Object.fromEntries(await readForm(request)));
  if (!parsed.success) return NextResponse.json({ error: 'Enter matching passwords with 12–72 characters (maximum 72 UTF-8 bytes), and a valid reset link.' }, { status: 400 });
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(parsed.data.token) }, include: { user: true } });
  if (!record || record.expiresAt <= new Date()) return NextResponse.json({ error: 'This reset link is invalid or expired. Request a new one.' }, { status: 400 });
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    await prisma.$transaction(async tx => {
      const consumed = await tx.passwordResetToken.deleteMany({ where: { id: record.id, expiresAt: { gt: new Date() } } });
      if (consumed.count !== 1) throw new Error('Reset link already used');
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash, authVersion: { increment: 1 } } });
      await tx.credentialSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.deleteMany({ where: { userId: record.userId } });
      if (record.user.organizationId) await tx.auditLog.create({ data: { userId: record.userId, organizationId: record.user.organizationId, actionType: 'PASSWORD_RESET', description: 'Password reset completed; all previous sessions revoked.' } });
    });
  } catch { return NextResponse.json({ error: 'This reset link is no longer valid. Request a new one.' }, { status: 400 }); }
  const response = NextResponse.json({ message: 'Password updated. Sign in with your new password.' });
  clearCredentialCookies(response); return response;
}
