import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { SimpleEmailService } from '@/core/simple-email';
import { allowCodeEmail, signInCodes } from '@/core/verificationToken';
import { parseSubscribeInput, signupSettings, type SubscribeInput } from '@/core/subscribeInput';
import { clientIp, retryText } from '@/core/rateLimit';
import { Prisma } from '@/generated/prisma/client';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SEND_FAILED = 'We couldn’t send your code just now. Please try again in a minute.';

// Starts a brief and emails a six-digit code to confirm the address. Nothing is
// delivered until the code is entered (the cron only sends to confirmed
// readers), so typing someone else's address does nothing.
//
// An address that already confirmed a brief, active or not, gets a sign-in
// code instead and its settings stay as they are: the answer looks the same,
// so the form can't be used to find out who reads or to change their brief.
export async function POST(request: NextRequest) {
  const parsed = parseSubscribeInput(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ success: false, message: parsed.message }, { status: 400 });
  }
  const input = parsed.data;

  const allowed = await allowCodeEmail(input.email, clientIp(request.headers));
  if (!allowed.ok) {
    return NextResponse.json(
      { success: false, message: `That’s a lot of codes. ${retryText(allowed.retryAfterSec)}` },
      { status: 429, headers: { 'Retry-After': String(allowed.retryAfterSec) } }
    );
  }

  const reader = await prisma.user.findUnique({ where: { email: input.email }, select: { name: true, emailVerified: true, preferredSendTime: true } });
  const sent =
    reader?.emailVerified && reader.preferredSendTime
      ? await sendSignInCode(input.email, reader.name)
      : await startBrief(input);

  if (!sent) return NextResponse.json({ success: false, message: SEND_FAILED }, { status: 502 });
  return NextResponse.json({ success: true });
}

async function sendSignInCode(email: string, name: string | null): Promise<boolean> {
  const code = await signInCodes().issue(email);
  return new SimpleEmailService().sendSignInCode(email, code, name ?? undefined);
}

// A new address, or one with no confirmed brief: save the answers and send the
// code. Nothing goes out until the code is entered, even for an address that
// signed in before (with Google, say): starting a brief needs its own yes.
async function startBrief(input: SubscribeInput): Promise<boolean> {
  const { email, name, level, preferredSendTime, frequency, dayOfWeek, dayOfMonth, timezone } = input;
  const existing = await prisma.user.findUnique({ where: { email }, include: { userInterests: true } });
  const settings = signupSettings(existing && { preferences: existing.preferences, topics: existing.userInterests }, input);
  const profile = {
    name: name || existing?.name || null,
    preferredSendTime,
    timezone,
    preferences: settings.preferences as Prisma.InputJsonObject,
    isActive: true,
  };

  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      const u = existing
        ? await tx.user.update({ where: { id: existing.id }, data: { ...profile, emailVerified: null } })
        : await tx.user.create({ data: { ...profile, email } });
      await tx.userInterest.deleteMany({ where: { userId: u.id } });
      if (settings.topics.length > 0) {
        await tx.userInterest.createMany({ data: settings.topics.map((t) => ({ userId: u.id, ...t })) });
      }
      return u;
    });
  } catch (error) {
    // The same address submitted twice at once: the other request created it
    // and is emailing the code. A second code would replace that one.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return true;
    throw error;
  }

  const code = await signInCodes().issue(email);
  return new SimpleEmailService().sendWelcomeEmail(email, user.name ?? undefined, code, {
    level,
    topics: settings.topics.filter((t) => t.weight > 0).map((t) => t.category), // kept settings too, for a returning reader
    frequency,
    preferredSendTime,
    dayOfWeek,
    dayOfMonth,
    timezone,
  });
}
