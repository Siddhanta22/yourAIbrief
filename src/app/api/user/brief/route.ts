import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/core/authOptions';
import { prisma } from '@/core/prisma';
import { isPaused, readerPrefs } from '@/core/readerPrefs';
import { nextBriefAt } from '@/core/deliveryTime';
import { isKnownTimezone } from '@/core/subscribeInput';

export const dynamic = 'force-dynamic';

// The signed-in reader's brief, for the bar on the edition: when the next one
// comes, the latest one, and the level and length to open the edition at.
// 'none' is someone who signed in but never finished signing up: the edition
// offers them the sign-up slips instead of the bar.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({ success: false }, { status: 401 });

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, isActive: true, preferences: true, preferredSendTime: true, timezone: true },
  });
  if (!user) return NextResponse.json({ success: false }, { status: 404 });

  const now = new Date();
  const prefs = readerPrefs(user.preferences);
  const paused = isPaused(user.preferences, now);
  const latest = await prisma.newsletterSubscription.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    select: { newsletterId: true },
  });

  return NextResponse.json({
    success: true,
    level: prefs.level,
    length: prefs.length,
    state: !user.preferredSendTime ? 'none' : !user.isActive ? 'off' : paused ? 'paused' : 'on',
    pausedUntil: paused ? prefs.pausedUntil : null,
    nextBriefAt: user.isActive && !paused ? nextBriefAt(user, now)?.toISOString() ?? null : null,
    timezone: user.timezone && isKnownTimezone(user.timezone) ? user.timezone : 'UTC',
    latestIssueId: latest?.newsletterId ?? null,
  });
}
