import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyPreferences, verifyUnsubscribe } from '@/core/signedLinks';
import { PreferenceError, preferenceChangeSchema, readerPrefs } from '@/core/readerPrefs';
import { TOPIC_SETTINGS } from '@/core/feedback';
import { STORY_TOPIC_IDS, type StoryTopicId } from '@/core/taxonomy';
import { isKnownTimezone, sendHour } from '@/core/subscribeInput';
import { ONE_TAP_ACTIONS, oneTap } from '@/core/oneTap';
import { signedInReader } from '@/core/session';
import { readerByEmail, readerView, saveReader, type ReaderChange, type StoredReader } from '@/core/readerStore';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The Your brief page's settings. Seeing or changing them needs the reader
// signed in, so a forwarded email shows a friend nothing. The one exception:
// the buttons in our emails ("Switch to weekly", "Pause 2 weeks"…) work from
// the signed link alone, and each does one small thing (see oneTap).

const SIGN_IN = { success: false, signIn: true };
const LINK_PROBLEM = 'This link doesn’t work any more. Use “Manage preferences” at the bottom of your latest brief.';
const TRY_AGAIN = 'That didn’t go through. Try again in a minute.';

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

export async function GET(request: NextRequest) {
  const reader = await signedInReader();
  if (!reader) return NextResponse.json(SIGN_IN, { status: 401 });
  // "Show more" asks for a longer list of past briefs; anything odd gets the usual ten.
  const asked = Number(request.nextUrl.searchParams.get('past'));
  const past = Number.isInteger(asked) && asked > 0 ? asked : undefined;
  return NextResponse.json({ success: true, reader: await readerView(reader, { past }) });
}

const tapSchema = z.object({
  email: z.string(),
  sig: z.string(),
  action: z.string(),
  topic: z.string().optional(),
});

const settingsSchema = z
  .object({
    change: preferenceChangeSchema.optional(),
    // Topics the reader sets by hand: theirs from then on, whatever their votes say.
    topicSettings: z.partialRecord(z.enum(STORY_TOPIC_IDS as unknown as [StoryTopicId, ...StoryTopicId[]]), z.enum(TOPIC_SETTINGS)).optional(),
    preferredSendTime: sendHour.optional(),
    name: z.string().trim().max(100).optional(),
    timezone: z.string().max(64).refine(isKnownTimezone).optional(),
  })
  .strict();

async function save(reader: StoredReader, change: ReaderChange) {
  try {
    await saveReader(reader, change);
    return null;
  } catch (error) {
    if (error instanceof PreferenceError) return fail(error.message, 400);
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);

  // A button in an email: the signed link is enough, for that one change.
  if (body && typeof body === 'object' && 'action' in body) {
    const tap = tapSchema.safeParse(body);
    if (!tap.success || !(ONE_TAP_ACTIONS as readonly string[]).includes(tap.data.action)) return fail(TRY_AGAIN, 400);
    const { email, sig, action, topic } = tap.data;
    // The unsubscribe link works too: whoever holds it can already stop all mail.
    if (!email || !(verifyPreferences(email, sig) || verifyUnsubscribe(email, sig))) return fail(LINK_PROBLEM, 403);

    const reader = await readerByEmail(email);
    if (!reader) return fail('We couldn’t find that subscription.', 404);
    if (!reader.isActive) return fail('This address is unsubscribed. Subscribe again from the homepage to start it back up.', 409);

    const done = oneTap(action, topic ?? null, readerPrefs(reader.preferences));
    if (!done) return fail(TRY_AGAIN, 400);
    const problem = await save(reader, { change: done.change, topicSettings: done.topicSettings });
    return problem ?? NextResponse.json({ success: true, done: done.done });
  }

  // Anything else is the page itself, for the signed-in reader only.
  const reader = await signedInReader();
  if (!reader) return NextResponse.json(SIGN_IN, { status: 401 });
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) return fail(TRY_AGAIN, 400);
  if (!reader.isActive && parsed.data.change) {
    return fail('Your brief is switched off. Start it again first, then change how it comes.', 409);
  }
  const problem = await save(reader, parsed.data);
  if (problem) return problem;
  const fresh = (await readerByEmail(reader.email)) ?? reader;
  return NextResponse.json({ success: true, reader: await readerView(fresh) });
}
