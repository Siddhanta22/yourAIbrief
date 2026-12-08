import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SimpleEmailService } from '@/lib/simple-email';
import { createSignInToken, buildVerifyLink } from '@/lib/verificationToken';
import { parseSubscribeInput, signupSettings } from '@/lib/subscribeInput';
import type { Prisma } from '@/generated/prisma/client';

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
  const { email, name, level, preferredSendTime, frequency, dayOfWeek, dayOfMonth, timezone } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, include: { userInterests: true } });
  // Signed in once but never subscribed (no send time yet) counts as new.
  if (existing?.isActive && existing.preferredSendTime) {
    return NextResponse.json({
      success: false,
      alreadySubscribed: true,
      message: 'You are already subscribed with this email address.',
    });
  }

  const settings = signupSettings(existing && { preferences: existing.preferences, topics: existing.userInterests }, parsed.data);
  const profile = {
    name: name || existing?.name || null,
    preferredSendTime,
    timezone,
    preferences: settings.preferences as Prisma.InputJsonObject,
    isActive: true,
  };

  // A returning (previously unsubscribed) address must confirm again before
  // anything is sent, so clear emailVerified.
  const user = await prisma.$transaction(async (tx) => {
    const u = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { ...profile, emailVerified: null } })
      : await tx.user.create({ data: { ...profile, email } });
    await tx.userInterest.deleteMany({ where: { userId: u.id } });
    if (settings.topics.length > 0) {
      await tx.userInterest.createMany({ data: settings.topics.map((t) => ({ userId: u.id, ...t })) });
    }
    return u;
  });

  let emailSent = false;
  try {
    const token = await createSignInToken(user.email);
    const verifyLink = buildVerifyLink(user.email, token, process.env.NEXTAUTH_URL || request.nextUrl.origin);
    emailSent = await new SimpleEmailService().sendWelcomeEmail(user.email, user.name || undefined, verifyLink, {
      level,
      topics: settings.topics.filter((t) => t.weight > 0).map((t) => t.category), // kept settings too, for a returning reader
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
