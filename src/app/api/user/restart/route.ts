import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/core/authOptions';
import { prisma } from '@/core/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Restart my brief" on the dashboard: an unsubscribed reader picks up where
// they left off, with the settings they had. Signing in proved the address.
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, message: 'Please sign in again.' }, { status: 401 });
  }
  const { count } = await prisma.user.updateMany({
    where: { email: session.user.email, preferredSendTime: { not: null } },
    data: { isActive: true },
  });
  if (count === 0) {
    return NextResponse.json({ success: false, message: 'There’s no brief to restart yet. Start one from the homepage.' }, { status: 409 });
  }
  return NextResponse.json({ success: true });
}
