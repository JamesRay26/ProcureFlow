import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import type { Prisma, User } from '@prisma/client';
import { roleLabel } from '@/lib/format';
import prisma from '@/lib/prisma';
import { registrationSchema, invitationSchema } from '@/lib/validations';
import { issueCredentialSession } from '@/lib/credential-sessions';
import { protectFormRequest, rateLimit, readForm, limitRequest } from '@/lib/request-security';

const recordJoin = (tx: Prisma.TransactionClient, user: User, organizationId: string) => tx.auditLog.create({ data: {
  actionType: 'INVITATION_ACCEPTED', description: `${user.name} (${user.email}) joined the workspace as ${roleLabel(user.role)}.`, userId: user.id, organizationId,
} });

export async function POST(request: Request) {
  const denied = protectFormRequest(request);
  if (denied) return denied;
  try {
    if (!await limitRequest(request, 'accept-invite', 15)) return NextResponse.json({ error: 'Try again later', code: 'RATE_LIMITED' }, { status: 429 });
    const formData = await readForm(request);
    const token = formData.get('token') as string;
    const name = formData.get('name') as string;
    const password = formData.get('password') as string;

    if (!token || !name || !password) {
      return NextResponse.redirect(new URL('/?error=missing_fields', process.env.NEXTAUTH_URL || request.url), 303);
    }

    // Find and validate invitation
    const invitation = await prisma.invitation.findUnique({ where: { token } });
    if (!invitation || new Date() > invitation.expiresAt) {
      return NextResponse.redirect(new URL('/?error=invalid_token', process.env.NEXTAUTH_URL || request.url), 303);
    }
    invitationSchema.parse(invitation);

    // Hash password
    const parsed = registrationSchema.safeParse({ email: invitation.email, name, password, accountType: 'employee' });
    if (!parsed.success) return NextResponse.redirect(new URL('/?error=invalid_registration', process.env.NEXTAUTH_URL || request.url), 303);
    if (!await rateLimit(`invite:${invitation.email}`, Date.now(), 5)) return NextResponse.redirect(new URL('/?error=rate_limited', process.env.NEXTAUTH_URL || request.url), 303);
    const passwordHash = await bcrypt.hash(password, 12);

    // Run transaction: Create User, Delete Invitation
    const user = await prisma.$transaction(async (tx) => {
      // Consume once inside the same transaction as user creation.
      await tx.invitation.delete({ where: { id: invitation.id, expiresAt: { gt: new Date() } } });
      const existing = await tx.user.findUnique({ where: { email: invitation.email } });
      if (existing) {
        if (existing.organizationId || !await bcrypt.compare(password, existing.passwordHash)) throw new Error('Existing account credentials or membership do not permit joining');
        const joined = await tx.user.update({ where: { id: existing.id, organizationId: null }, data: { organizationId: invitation.organizationId, role: invitation.role } });
        await recordJoin(tx, joined, invitation.organizationId);
        return joined;
      }
      const newUser = await tx.user.create({
        data: {
          email: invitation.email,
          name,
          passwordHash,
          role: invitation.role,
          organizationId: invitation.organizationId
        }
      });
      await recordJoin(tx, newUser, invitation.organizationId);
      return newUser;
    });

    // Sign them in
    const response = NextResponse.redirect(new URL('/dashboard', process.env.NEXTAUTH_URL || request.url), 303);
    await issueCredentialSession(response, user.id);
    return response;

  } catch (error) {
    console.error("Accept Invite Error:", error);
    return NextResponse.redirect(new URL('/?error=server_error', process.env.NEXTAUTH_URL || request.url), 303);
  }
}
