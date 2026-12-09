import { PrismaAdapter } from '@auth/prisma-adapter';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { z } from 'zod';
import { SessionStrategy } from 'next-auth';
import { prisma } from './prisma';
import { sendYoureIn } from './lifecycleSend';
import { signInCodes } from './verificationToken';
import { clientIp } from './rateLimit';

// Shown on the sign-in page when an address has used up its tries.
export const TOO_MANY_TRIES = 'TooManyTries';

export const authOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    // Email-first auth: a session is only issued once the caller proves they
    // own the address by entering the six-digit code emailed to it (sent by
    // /api/subscribe and /api/auth/request-code).
    CredentialsProvider({
      id: 'email',
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email' },
        code: { label: 'Code', type: 'text' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.code) {
          return null;
        }

        const email = (credentials.email as string).trim().toLowerCase();
        // Only an address signs in: the codes for changing email or deleting an
        // account share the code store, under identifiers that aren't addresses.
        if (!z.email().safeParse(email).success) return null;
        const ip = clientIp(new Headers((req?.headers ?? {}) as Record<string, string>));
        const result = await signInCodes().redeem(email, credentials.code as string, ip);
        if (result === 'locked') throw new Error(TOO_MANY_TRIES);
        if (result === 'wrong') return null;

        let user = await prisma.user.findUnique({ where: { email } });

        if (!user) {
          user = await prisma.user.create({
            data: {
              email,
              name: null,
              isActive: true,
              emailVerified: new Date(),
            },
          });
        } else if (!user.emailVerified) {
          user = await prisma.user.update({
            where: { email },
            data: { emailVerified: new Date() },
          });
          await sendYoureIn(user.id);
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
        };
      },
    }),
  ],
  // NextAuth v4's CredentialsProvider cannot create database sessions - it only
  // supports JWT sessions. Since this app mixes Google OAuth with a Credentials
  // provider, session storage must be JWT for the email sign-in flow to work at all.
  session: {
    strategy: 'jwt' as SessionStrategy,
  },
  pages: {
    signIn: '/auth/signin',
  },
  callbacks: {
    async session({ session, token }: { session: any; token?: any }) {
      if (session.user && token?.sub) {
        session.user.id = token.sub;
        const dbUser = await prisma.user.findUnique({ where: { id: token.sub }, select: { email: true, name: true, role: true, isActive: true, preferredSendTime: true } });
        // From the database, not the token: the reader may have changed their
        // email or name since signing in on this device.
        if (dbUser) {
          session.user.email = dbUser.email;
          session.user.name = dbUser.name;
        }
        session.user.role = dbUser?.role;
        // Whether they get a brief now (scheduled and switched on).
        session.user.isReader = !!dbUser?.isActive && !!dbUser.preferredSendTime;
      }
      return session;
    },
    async redirect({ url, baseUrl }: { url: string; baseUrl: string }) {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      try {
        if (new URL(url).origin === new URL(baseUrl).origin) return url;
      } catch {
        // not a valid absolute URL
      }
      return baseUrl;
    },
  },
  events: {
    // Google has already verified the address, so a Google sign-in confirms the
    // subscription the same way clicking the emailed link does.
    async signIn({ user, account, profile }: { user: { id?: string }; account: { provider?: string } | null; profile?: any }) {
      if (account?.provider === 'google' && profile?.email_verified && user.id) {
        const confirmed = await prisma.user.updateMany({ where: { id: user.id, emailVerified: null }, data: { emailVerified: new Date() } });
        if (confirmed.count > 0) await sendYoureIn(user.id);
      }
    },
  },
}; 