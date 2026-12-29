import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { loginSchema } from '@/lib/validations';
import { issueCredentialSession } from '@/lib/credential-sessions';
import { protectFormRequest, rateLimit, readForm, limitRequest, refundAttempt, ipKey } from '@/lib/request-security';

export async function POST(request: Request) {
  const denied = protectFormRequest(request);
  if (denied) return denied;
  const redirect = (error: string) => NextResponse.redirect(new URL(`/?error=${error}`, process.env.NEXTAUTH_URL || request.url), 303);
  try {
    if (!await limitRequest(request, 'login')) return redirect('rate_limited');
    const form = await readForm(request);
    const parsed = loginSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return redirect('missing_fields');
    const { email, password } = parsed.data;
    if (!await rateLimit(`login:${email}`)) return redirect('rate_limited');
    const user = await prisma.user.findUnique({ where: { email } });
    // Perform the same expensive KDF even for an unknown email.
    const valid = await bcrypt.compare(password, user?.passwordHash || '$2b$12$C6UzMDM.H6dfI/f/IKcEe.5dt7vZhxNUDc41h6vDw6mjNBMnz2eSe');
    if (!user || !valid) return redirect('invalid_credentials');
    const response = NextResponse.redirect(new URL('/dashboard', process.env.NEXTAUTH_URL || request.url), 303);
    await issueCredentialSession(response, user.id);
    await Promise.all([refundAttempt(`login:${email}`), refundAttempt(ipKey(request, 'login'))]);
    return response;
  } catch (error) {
    console.error('Login failed', error instanceof Error ? error.name : 'UnknownError');
    return redirect('server_error');
  }
}
