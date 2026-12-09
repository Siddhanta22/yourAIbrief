import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/core/prisma';
import { readVote } from '@/core/signedLinks';
import { clickedStory } from '@/core/storyClicks';
import { STORY_VOTE, VOTE_REASONS } from '@/core/feedback';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Records a 👍 / 👎 from the /feedback page. The email link only opens that
// page; the vote is a POST, so link scanners never vote. A reader has one vote
// per story: voting again, or adding a reason to a 👎, replaces it.
const bodySchema = z
  .object({
    n: z.string().max(100),
    u: z.string().max(2000),
    v: z.enum(['up', 'down']),
    sig: z.string().max(200),
    reason: z.enum(VOTE_REASONS).optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: 'That didn’t go through. Try again in a minute.' }, { status: 400 });
  const { reason, ...link } = parsed.data;
  const vote = readVote(new URLSearchParams(link));
  if (!vote) return NextResponse.json({ success: false, message: 'This link doesn’t work any more. Try the one in your latest brief.' }, { status: 403 });
  if (reason && vote.vote !== 'down') {
    return NextResponse.json({ success: false, message: 'Reasons go with a 👎.' }, { status: 400 });
  }

  const issue = await prisma.newsletter.findUnique({
    where: { id: vote.newsletterId },
    select: { sections: true, subscriptions: { select: { userId: true }, take: 1 } },
  });
  const userId = issue?.subscriptions[0]?.userId;
  const story = issue ? clickedStory(issue.sections, vote.url) : null;
  if (!userId || !story) {
    return NextResponse.json({ success: false, message: 'We could not find that story any more.' }, { status: 404 });
  }

  const eventData = { newsletterId: vote.newsletterId, ...story, vote: vote.vote, reason: reason ?? null };
  const existing = await prisma.userAnalytics.findFirst({
    where: {
      userId,
      eventType: STORY_VOTE,
      AND: [
        { eventData: { path: ['newsletterId'], equals: vote.newsletterId } },
        { eventData: { path: ['url'], equals: vote.url } },
      ],
    },
    select: { id: true },
  });
  if (existing) {
    await prisma.userAnalytics.update({ where: { id: existing.id }, data: { eventData, timestamp: new Date() } });
  } else {
    await prisma.userAnalytics.create({ data: { userId, eventType: STORY_VOTE, eventData } });
  }

  return NextResponse.json({ success: true, title: story.title, topic: story.topic, vote: vote.vote, reason: reason ?? null });
}
