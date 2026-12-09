import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/core/prisma';
import { authOptions } from '@/core/authOptions';
import { readerSummary } from '@/core/readerSummary';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The signed-in reader's account and a summary of their brief, for the
// dashboard. Settings are changed in one place only: /preferences (see /api/user/manage).
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({ where: { email: session.user.email }, include: { userInterests: true } });
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    const [newslettersReceived, lastDelivery] = await Promise.all([
      prisma.emailLog.count({ where: { to: user.email, status: { in: ['SENT', 'DELIVERED'] } } }),
      prisma.emailLog.findFirst({
        where: { to: user.email, status: { in: ['SENT', 'DELIVERED'] } },
        orderBy: { sentAt: 'desc' },
        select: { sentAt: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      name: user.name,
      isActive: user.isActive,
      emailConfirmed: !!user.emailVerified,
      brief: readerSummary(user),
      stats: {
        newslettersReceived,
        memberSince: user.createdAt,
        lastDelivery: lastDelivery?.sentAt ?? null,
      },
    });
  } catch (error) {
    console.error('Get preferences error:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch preferences' }, { status: 500 });
  }
}
