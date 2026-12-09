import { prisma } from '@/core/prisma';
import { STORY_CLICK } from '@/core/storyClicks';
import { STORY_VOTE, chosenSettings, offerBuilderLevel, topicTaste, topicToTurnDown, type Signal, type TopicTaste } from '@/core/feedback';
import type { IssueOffer } from '@/core/newsletterEmail';
import type { Level } from '@/core/readerPrefs';
import type { StoryTopicId } from '@/core/taxonomy';

// A reader's taste, read from their settings and their stored votes and clicks
// (UserAnalytics): used by each send and shown on the preferences page.

// When the brief last offered each change, so it waits for new signals before asking again.
const LESS_ASKED = 'offer_less_asked';
const BUILDER_ASKED = 'offer_builder_asked';
const DAY_MS = 24 * 60 * 60 * 1000;
const SIGNAL_DAYS = 90;
// Clicks on these count as technical reading (see offerBuilderLevel).
const TECHNICAL_SECTIONS = new Set(['lab', 'hood']);

interface StoredEvent {
  url?: unknown;
  topic?: unknown;
  section?: unknown;
  vote?: unknown;
  reason?: unknown;
}

// What the reader's settings, votes and clicks say: their weight for each
// topic, and at most one change to offer. A failure only means no tuning.
export async function readerTaste(
  user: { id: string; userInterests: { category: string; weight: number }[] },
  { level, now }: { level: Level; now: Date }
): Promise<{ taste: Record<StoryTopicId, TopicTaste>; offer: IssueOffer | null }> {
  const chosen = chosenSettings(user.userInterests);
  try {
    const events = await prisma.userAnalytics.findMany({
      where: {
        userId: user.id,
        eventType: { in: [STORY_VOTE, STORY_CLICK, LESS_ASKED, BUILDER_ASKED] },
        timestamp: { gte: new Date(now.getTime() - SIGNAL_DAYS * DAY_MS) },
      },
      select: { eventType: true, eventData: true, timestamp: true },
    });
    const signals: Signal[] = [];
    const notMyTopic: { url: string; topic: string; at: Date }[] = [];
    const knewIt: { url: string; at: Date }[] = [];
    const technicalReads: { url: string; at: Date }[] = [];
    const lessAsked: { topic: string; at: Date }[] = [];
    let builderAsked: Date | null = null;
    for (const e of events) {
      const d = (e.eventData ?? {}) as StoredEvent;
      const at = e.timestamp;
      if (e.eventType === LESS_ASKED && typeof d.topic === 'string') lessAsked.push({ topic: d.topic, at });
      if (e.eventType === BUILDER_ASKED && (!builderAsked || at > builderAsked)) builderAsked = at;
      if (typeof d.url !== 'string' || typeof d.topic !== 'string') continue;
      const story = { url: d.url, topic: d.topic, at };
      if (e.eventType === STORY_CLICK) {
        signals.push({ ...story, kind: 'click' });
        if (typeof d.section === 'string' && TECHNICAL_SECTIONS.has(d.section)) technicalReads.push(story);
      }
      if (e.eventType === STORY_VOTE && (d.vote === 'up' || d.vote === 'down')) {
        signals.push({ ...story, kind: d.vote });
        if (d.reason === 'not_my_topic') notMyTopic.push(story);
        if (d.reason === 'knew_it') knewIt.push(story);
      }
    }
    const taste = topicTaste(chosen, signals, now);
    const turnDown = topicToTurnDown(taste, notMyTopic, lessAsked);
    const offer: IssueOffer | null = turnDown
      ? { kind: 'less', topic: turnDown }
      : offerBuilderLevel({ level, technicalReads, knewIt, lastAsked: builderAsked, now })
        ? { kind: 'builder' }
        : null;
    return { taste, offer };
  } catch (error) {
    console.error('[Taste] could not read votes and clicks:', error);
    return { taste: topicTaste(chosen, [], now), offer: null };
  }
}

// Called once the offer has gone out: asking resets its count.
export async function recordOfferAsked(userId: string, offer: IssueOffer): Promise<void> {
  const asked = offer.kind === 'less' ? { eventType: LESS_ASKED, eventData: { topic: offer.topic } } : { eventType: BUILDER_ASKED, eventData: {} };
  await prisma.userAnalytics.create({ data: { userId, ...asked } });
}
