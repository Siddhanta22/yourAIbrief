import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/core/authOptions';
import { buildPreferencesUrl } from '@/core/signedLinks';
import { prisma } from '@/core/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Manage your brief →" on the site: sends a signed-in reader to the same
// preferences page their emails link to, so settings live in one place.
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const origin = process.env.NEXTAUTH_URL || request.nextUrl.origin;
  if (!session?.user?.email) return NextResponse.redirect(new URL('/auth/signin?callbackUrl=/api/user/manage', origin));
  const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { isActive: true, preferredSendTime: true } });
  // Never had a brief: start one.
  if (!user?.preferredSendTime) return NextResponse.redirect(new URL('/#subscribe', origin));
  // Unsubscribed: the dashboard offers "Restart my brief".
  if (!user.isActive) return NextResponse.redirect(new URL('/dashboard', origin));
  return NextResponse.redirect(buildPreferencesUrl(origin, session.user.email));
}
