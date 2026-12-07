import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { buildUnsubscribeUrl, verifyPreferences, verifyUnsubscribe } from '@/lib/signedLinks';
import { applyPreferenceChange, preferenceChangeSchema, readerPrefs } from '@/lib/readerPrefs';
import { TOPIC_IDS } from '@/lib/topics';
import { isKnownTimezone } from '@/lib/subscribeInput';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A reader's settings, reached from the signed links in our emails (no sign-in).
// The preferences link or the unsubscribe link both work: whoever holds the
// unsubscribe link can already stop all mail, so pausing or changing settings
// gives them nothing more.

function authorized(email: string, sig: string | null): boolean {
  return !!email && (verifyPreferences(email, sig) || verifyUnsubscribe(email, sig));
}

async function findReader(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    include: { userInterests: true },
  });
}

function view(user: NonNullable<Awaited<ReturnType<typeof findReader>>>) {
  return {
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    topics: user.userInterests.map((i) => i.category),
    preferredSendTime: user.preferredSendTime ?? '08:00',
    timezone: user.timezone ?? 'UTC',
    ...readerPrefs(user.preferences),
    unsubscribeUrl: buildUnsubscribeUrl(process.env.NEXTAUTH_URL || 'http://localhost:3000', user.email),
  };
}

const LINK_PROBLEM = 'This link is invalid or was changed. Use the "Manage preferences" link from one of our emails.';

export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get('email') ?? '';
  if (!authorized(email, request.nextUrl.searchParams.get('sig'))) {
    return NextResponse.json({ success: false, message: LINK_PROBLEM }, { status: 403 });
  }
  const user = await findReader(email);
  if (!user) return NextResponse.json({ success: false, message: 'We could not find that subscription.' }, { status: 404 });
  return NextResponse.json({ success: true, reader: view(user) });
}

const updateSchema = z
  .object({
    email: z.string(),
    sig: z.string(),
    change: preferenceChangeSchema.optional(),
    topics: z
      .array(z.string())
      .max(20)
      .transform((ids) => [...new Set(ids)].filter((id) => (TOPIC_IDS as readonly string[]).includes(id)))
      .optional(),
    preferredSendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    timezone: z.string().max(64).refine(isKnownTimezone).optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'That change was not understood.' }, { status: 400 });
  }
  const { email, sig, change, topics, preferredSendTime, timezone } = parsed.data;
  if (!authorized(email, sig)) return NextResponse.json({ success: false, message: LINK_PROBLEM }, { status: 403 });

  const user = await findReader(email);
  if (!user) return NextResponse.json({ success: false, message: 'We could not find that subscription.' }, { status: 404 });
  if (!user.isActive) {
    return NextResponse.json(
      { success: false, message: 'This address is unsubscribed. Subscribe again from the homepage to choose new settings.' },
      { status: 409 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        ...(change ? { preferences: applyPreferenceChange(user.preferences, change, new Date()) as any } : {}),
        ...(preferredSendTime ? { preferredSendTime } : {}),
        ...(timezone ? { timezone } : {}),
      },
    });
    if (topics) {
      await tx.userInterest.deleteMany({ where: { userId: user.id } });
      if (topics.length > 0) await tx.userInterest.createMany({ data: topics.map((category) => ({ userId: user.id, category })) });
    }
  });
  await prisma.userAnalytics
    .create({ data: { userId: user.id, eventType: 'preferences_changed', eventData: { change: change ?? null, topics: topics ?? null } as any } })
    .catch(() => {});

  return NextResponse.json({ success: true, reader: view((await findReader(email))!) });
}
