import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { buildPreferencesUrl } from '@/lib/signedLinks';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Manage your brief →" on the site: sends a signed-in reader to the same
// preferences page their emails link to, so settings live in one place.
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const origin = process.env.NEXTAUTH_URL || request.nextUrl.origin;
  if (!session?.user?.email) return NextResponse.redirect(new URL('/auth/signin?callbackUrl=/api/user/manage', origin));
  // Signed in without a brief (never subscribed, or unsubscribed): start one instead.
  const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { isActive: true, preferredSendTime: true } });
  if (!user?.isActive || !user.preferredSendTime) return NextResponse.redirect(new URL('/#subscribe', origin));
  return NextResponse.redirect(buildPreferencesUrl(origin, session.user.email));
}
