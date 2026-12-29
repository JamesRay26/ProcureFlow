import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import prisma from './prisma';

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    }),
  ],
  callbacks: {
    async signIn({ user, profile }) {
      const verified = profile && 'email_verified' in profile && profile.email_verified === true;
      if (!verified || !user.email) return false;
      const member = await prisma.user.findUnique({ where: { email: user.email.toLowerCase() } });
      return !!member?.organizationId;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const member = await prisma.user.findUnique({ where: { email: user.email.toLowerCase() } });
        token.authVersion = member?.authVersion;
      }
      return token;
    },
    async session({ session, token }) {
      const member = session.user?.email ? await prisma.user.findUnique({ where: { email: session.user.email.toLowerCase() } }) : null;
      if (!member || token.authVersion !== member.authVersion) return { ...session, user: undefined, expires: new Date(0).toISOString() };
      return session;
    },
  },
  session: { strategy: 'jwt', maxAge: 7 * 24 * 3600 },
  pages: {
    signIn: '/',
    error: '/',
  },
  secret: process.env.NEXTAUTH_SECRET,
};
