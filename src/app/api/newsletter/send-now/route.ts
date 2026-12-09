import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { requireAdmin } from '@/core/requireAdmin';
import { deliverIssue } from '@/core/delivery';

export const dynamic = 'force-dynamic';

// Admin only: send one subscriber their issue right now, outside their schedule.
export async function POST(request: NextRequest) {
  const unauthorized = await requireAdmin();
  if (unauthorized) return unauthorized;

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    return NextResponse.json({ success: false, message: 'Email is required' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { email }, include: { userInterests: true } });
  if (!user) return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
  if (!user.isActive) return NextResponse.json({ success: false, message: 'User is unsubscribed' }, { status: 400 });
  if (!user.emailVerified) return NextResponse.json({ success: false, message: 'Email not confirmed' }, { status: 400 });

  // Outside the schedule, so the last day's news rather than what came after the last scheduled brief.
  const now = new Date();
  const result = await deliverIssue(user, {
    title: body.testMode ? 'Test Newsletter - Your AI Brief' : undefined,
    now,
    since: new Date(now.getTime() - 24 * 60 * 60 * 1000),
  });
  const status = result === 'sent' ? 200 : result === 'empty' ? 409 : 502;
  const message = { sent: 'Newsletter sent.', empty: 'No stories available right now.', failed: 'Sending failed.' }[result];
  return NextResponse.json({ success: result === 'sent', result, message }, { status });
}
