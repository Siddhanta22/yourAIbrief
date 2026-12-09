import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/core/prisma';
import { buildUnsubscribeUrl, verifyPreferences, verifyUnsubscribe } from '@/core/signedLinks';
import { PreferenceError, applyPreferenceChange, preferenceChangeSchema, readerPrefs } from '@/core/readerPrefs';
import { SETTING_WEIGHT, TOPIC_SETTINGS } from '@/core/feedback';
import { readerTaste } from '@/core/readerTaste';
import { STORY_TOPIC_IDS, type StoryTopicId } from '@/core/taxonomy';
import { isKnownTimezone, sendHour } from '@/core/subscribeInput';
import { parsePreferredHour } from '@/core/deliveryTime';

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

// Each topic's setting, whether the reader chose it, and which way their votes
// have nudged it (for the "Tuned from your votes" note).
async function view(user: NonNullable<Awaited<ReturnType<typeof findReader>>>) {
  const prefs = readerPrefs(user.preferences);
  const { taste } = await readerTaste(user, { level: prefs.level, now: new Date() });
  return {
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    topics: Object.fromEntries(
      Object.entries(taste).map(([id, t]) => [id, { setting: t.setting, byHand: t.byHand, tuned: t.byHand || t.weight === 0 ? null : t.weight > 0 ? 'up' : 'down' }])
    ),
    preferredSendTime: `${String(parsePreferredHour(user.preferredSendTime) ?? 8).padStart(2, '0')}:00`, // the hour it really goes out
    timezone: user.timezone ?? 'UTC',
    ...prefs,
    unsubscribeUrl: buildUnsubscribeUrl(process.env.NEXTAUTH_URL || 'http://localhost:3000', user.email),
  };
}

const LINK_PROBLEM = 'This link doesn’t work any more. Use “Manage preferences” at the bottom of your latest brief.';

export async function GET(request: NextRequest) {
  const email = request.nextUrl.searchParams.get('email') ?? '';
  if (!authorized(email, request.nextUrl.searchParams.get('sig'))) {
    return NextResponse.json({ success: false, message: LINK_PROBLEM }, { status: 403 });
  }
  const user = await findReader(email);
  if (!user) return NextResponse.json({ success: false, message: 'We couldn’t find that subscription.' }, { status: 404 });
  return NextResponse.json({ success: true, reader: await view(user) });
}

const updateSchema = z
  .object({
    email: z.string(),
    sig: z.string(),
    change: preferenceChangeSchema.optional(),
    // Topics the reader sets by hand: theirs from then on, whatever their votes say.
    topicSettings: z.partialRecord(z.enum(STORY_TOPIC_IDS as unknown as [StoryTopicId, ...StoryTopicId[]]), z.enum(TOPIC_SETTINGS)).optional(),
    preferredSendTime: sendHour.optional(),
    name: z.string().trim().max(100).optional(),
    timezone: z.string().max(64).refine(isKnownTimezone).optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'That didn’t go through. Try again in a minute.' }, { status: 400 });
  }
  const { email, sig, change, topicSettings, preferredSendTime, timezone, name } = parsed.data;
  if (!authorized(email, sig)) return NextResponse.json({ success: false, message: LINK_PROBLEM }, { status: 403 });

  const user = await findReader(email);
  if (!user) return NextResponse.json({ success: false, message: 'We couldn’t find that subscription.' }, { status: 404 });
  if (!user.isActive) {
    return NextResponse.json(
      { success: false, message: 'This address is unsubscribed. Subscribe again from the homepage to choose new settings.' },
      { status: 409 }
    );
  }

  let preferences: Record<string, unknown> | undefined;
  try {
    preferences = change ? applyPreferenceChange(user.preferences, change, new Date()) : undefined;
  } catch (error) {
    if (error instanceof PreferenceError) return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        ...(preferences ? { preferences: preferences as any } : {}),
        ...(preferredSendTime ? { preferredSendTime } : {}),
        ...(timezone ? { timezone } : {}),
        ...(name !== undefined ? { name: name || null } : {}),
      },
    });
    for (const [category, setting] of Object.entries(topicSettings ?? {})) {
      const weight = SETTING_WEIGHT[setting];
      await tx.userInterest.upsert({
        where: { userId_category: { userId: user.id, category } },
        create: { userId: user.id, category, weight },
        update: { weight },
      });
    }
  });
  await prisma.userAnalytics
    .create({ data: { userId: user.id, eventType: 'preferences_changed', eventData: { change: change ?? null, topicSettings: topicSettings ?? null } as any } })
    .catch(() => {});

  return NextResponse.json({ success: true, reader: await view((await findReader(email))!) });
}
