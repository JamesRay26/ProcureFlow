import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { randomBytes } from 'node:crypto';
import { getCurrentUser, getIpAddress } from '@/lib/session';
import { invitationSchema } from '@/lib/validations';
import { protectFormRequest, rateLimit, readForm } from '@/lib/request-security';
import { roleLabel } from '@/lib/format';
import { mailConfigured, sendTransactionalMail } from '@/lib/mail';

export async function POST(request: Request) {
  // A browser form needs a readable page, API callers need the status code.
  const fail = (error: string, code: string, status: number) => request.headers.get('accept')?.includes('text/html') && status !== 401
    ? NextResponse.redirect(new URL(`/dashboard/team?error=${code}`, process.env.NEXTAUTH_URL || request.url), 303)
    : NextResponse.json({ error, code }, { status });
  const denied = protectFormRequest(request);
  if (denied) return denied;
  try {
    const admin = await getCurrentUser();
    if (!admin) return fail('Unauthorized', 'UNAUTHORIZED', 401);
    if (admin.role !== 'ADMIN' || !admin.organizationId) return fail('Forbidden', 'FORBIDDEN', 403);
    const parsed = invitationSchema.safeParse(Object.fromEntries(await readForm(request)));
    if (!parsed.success) return fail('Invalid email or role', 'VALIDATION_ERROR', 400);
    if (!await rateLimit(`send-invite:${admin.id}`, Date.now(), 20)) return fail('Try again later', 'RATE_LIMITED', 429);
    const { email, role } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing?.organizationId) return fail('Account already belongs to a workspace', 'CONFLICT', 409);
    if (!mailConfigured() || !process.env.NEXTAUTH_URL) {
      return fail('Invitation email service is not configured', 'SERVICE_UNAVAILABLE', 503);
    }
    const token = randomBytes(32).toString('hex');
    const inviteUrl = new URL('/auth/accept-invite', process.env.NEXTAUTH_URL);
    inviteUrl.searchParams.set('token', token);
    const invitation = await prisma.invitation.create({ data: { email, role, token, organizationId: admin.organizationId, expiresAt: new Date(Date.now() + 7 * 86400000) } });
    try {
      await sendTransactionalMail(email, 'Your ProcureFlow workspace invitation', `${admin.name} invited you to ${admin.organization?.name} as ${roleLabel(role)}. Accept within 7 days: ${inviteUrl}`);
    } catch (error) {
      await prisma.invitation.deleteMany({ where: { id: invitation.id } });
      throw error;
    }
    await prisma.auditLog.create({ data: { actionType: 'INVITATION_SENT', description: `${admin.name} invited ${email} as ${roleLabel(role)}.`, ipAddress: await getIpAddress(), userId: admin.id, organizationId: admin.organizationId } });
    return NextResponse.redirect(new URL(`/dashboard/team?invite=success&email=${encodeURIComponent(email)}`, process.env.NEXTAUTH_URL || request.url), 303);
  } catch (error) {
    console.error('Invitation delivery failed', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.redirect(new URL('/dashboard/team?error=server_error', process.env.NEXTAUTH_URL || request.url), 303);
  }
}
