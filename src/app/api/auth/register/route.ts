import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { registrationSchema } from '@/lib/validations';
import { issueCredentialSession } from '@/lib/credential-sessions';
import { protectFormRequest, rateLimit, readForm, limitRequest } from '@/lib/request-security';

export async function POST(request: Request) {
  const denied = protectFormRequest(request);
  if (denied) return denied;
  if (process.env.ALLOW_PUBLIC_REGISTRATION !== 'true' && process.env.NODE_ENV !== 'test') return NextResponse.json({ error: 'Registration is invite-only', code: 'REGISTRATION_DISABLED' }, { status: 403 });
  try {
    if (!await limitRequest(request, 'registration', 10)) return NextResponse.json({ error: 'Try again later', code: 'RATE_LIMITED' }, { status: 429 });
    const formData = await readForm(request);
    const parsed = registrationSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return NextResponse.redirect(new URL('/?error=invalid_registration', process.env.NEXTAUTH_URL || request.url), 303);
    const { accountType, email, password, name } = parsed.data;
    if (!await rateLimit(`registration:${email}`, Date.now(), 5)) return NextResponse.redirect(new URL('/?error=rate_limited', process.env.NEXTAUTH_URL || request.url), 303);

    if (!email || !password) {
      return NextResponse.redirect(new URL('/?error=missing_fields', process.env.NEXTAUTH_URL || request.url), 303);
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.redirect(new URL('/?error=email_exists', process.env.NEXTAUTH_URL || request.url), 303);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    let newUser;

    if (accountType === 'admin') {
      const companyName = parsed.data.companyName;
      if (!companyName) {
        return NextResponse.redirect(new URL('/?error=missing_company', process.env.NEXTAUTH_URL || request.url), 303);
      }
      
      // Create Organization and Admin User
      const organization = await prisma.organization.create({
        data: {
          name: companyName,
          members: {
            create: { email, passwordHash, name, role: 'ADMIN' }
          }
        },
        include: { members: true }
      });
      newUser = organization.members[0];
    } else {
      // Create independent Employee (Waiting for organization assignment)
      newUser = await prisma.user.create({
        data: { email, passwordHash, name, role: 'WAREHOUSE_STAFF' }
      });
    }

    const response = NextResponse.redirect(new URL('/dashboard', process.env.NEXTAUTH_URL || request.url), 303);
    await issueCredentialSession(response, newUser.id);
    return response;

  } catch (error) {
    console.error("Registration Error:", error);
    return NextResponse.redirect(new URL('/?error=server_error', process.env.NEXTAUTH_URL || request.url), 303);
  }
}
