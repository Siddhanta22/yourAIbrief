import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Used by the signup form to choose between "send a sign-in link" and "new
// signup". Unauthenticated, so it returns nothing beyond those flags.
export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get('email')?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ success: false, message: 'Email parameter is required' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { emailVerified: true, isActive: true, preferredSendTime: true } });
  if (!user) return NextResponse.json({ exists: false });

    // Signed in once but never subscribed (no send time): the form treats them as new.
  return NextResponse.json({ exists: true, emailVerified: !!user.emailVerified, isActive: user.isActive && !!user.preferredSendTime });
}
