import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SimpleEmailService } from '@/lib/simple-email';
import { createSignInToken, buildVerifyLink } from '@/lib/verificationToken';
import { parseSubscribeInput } from '@/lib/subscribeInput';
import { SETTING_WEIGHT } from '@/lib/feedback';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Creates (or reactivates) a subscription and emails a confirmation link.
// Nothing is delivered until that link is clicked: the cron only sends to
// users with emailVerified set, so typing someone else's address does nothing.
export async function POST(request: NextRequest) {
  const parsed = parseSubscribeInput(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ success: false, message: parsed.message }, { status: 400 });
  }
  const { email, name, level, topics, preferredSendTime, frequency, dayOfWeek, dayOfMonth, timezone } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.isActive) {
    return NextResponse.json({
      success: false,
      alreadySubscribed: true,
      message: 'You are already subscribed with this email address.',
    });
  }

  const profile = {
    name: name || null,
    preferredSendTime,
    timezone,
    preferences: { frequency, dayOfWeek, dayOfMonth, level },
    isActive: true,
  };

  // A returning (previously unsubscribed) address must confirm again before
  // anything is sent, so clear emailVerified.
  const user = await prisma.$transaction(async (tx) => {
    const u = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { ...profile, emailVerified: null } })
      : await tx.user.create({ data: { ...profile, email } });
    await tx.userInterest.deleteMany({ where: { userId: u.id } });
    // Topics picked at signup are set to More by the reader's own hand.
    if (topics.length > 0) {
      await tx.userInterest.createMany({ data: topics.map((category) => ({ userId: u.id, category, weight: SETTING_WEIGHT.more })) });
    }
    return u;
  });

  let emailSent = false;
  try {
    const token = await createSignInToken(user.email);
    const verifyLink = buildVerifyLink(user.email, token, process.env.NEXTAUTH_URL || request.nextUrl.origin);
    emailSent = await new SimpleEmailService().sendWelcomeEmail(user.email, user.name || undefined, verifyLink, {
      level,
      topics,
      frequency,
      preferredSendTime,
      dayOfWeek,
      dayOfMonth,
      timezone,
    });
  } catch (error) {
    console.error('[Subscribe] confirmation email failed:', error);
  }

  return NextResponse.json({
    success: true,
    emailSent,
    message: emailSent
      ? 'Almost done! Check your email and click the link to confirm your subscription.'
      : "You're signed up, but we couldn't send your confirmation email right now. Please try signing in again shortly.",
    user: { id: user.id, email: user.email, name: user.name },
  });
}
