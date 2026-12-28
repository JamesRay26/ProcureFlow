import { cookies, headers } from 'next/headers';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import prisma from '@/lib/prisma';
import { verifyAccessToken } from './session-token';

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const claims = verifyAccessToken(cookieStore.get('session_user')?.value);

  // 1. Check manual credentials cookie first
  if (claims) {
    const session = await prisma.credentialSession.findFirst({
      where: { id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      include: { user: { include: { organization: true } } },
    });
    if (session) return session.user;
  }

  // 2. Check NextAuth OAuth session
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.email) {
      const user = await prisma.user.findUnique({
        where: { email: session.user.email },
        include: { organization: true }
      });
      if (user) return user;
    }
  } catch {
    // NextAuth fallback
  }

  return null;
}

export async function getIpAddress() {
  const headersList = await headers();
  // Vercel sets these headers itself; elsewhere they are trusted only when configured.
  if (process.env.VERCEL !== '1' && process.env.TRUST_PROXY !== 'true') return 'unknown';
  const forwardedFor = headersList.get('x-forwarded-for');
  if (forwardedFor) {
    return forwardedFor.split(',')[0].trim();
  }
  return headersList.get('x-real-ip') || '127.0.0.1';
}
