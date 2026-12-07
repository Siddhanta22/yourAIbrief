import { prisma } from '@/lib/prisma';
import { ContentCurationService } from '@/lib/content-curation';
import { SimpleEmailService } from '@/lib/simple-email';
import { renderNewsletterEmail } from '@/lib/newsletterEmail';
import { applyPreferenceChange, readerPrefs, storiesPerSection } from '@/lib/readerPrefs';
import { STORY_CLICK } from '@/lib/storyClicks';
import { REPORT_WINDOW_DAYS, STORY_VOTE, lowQualityOutlets, sectionOrder, topicToDrop, type Signal } from '@/lib/feedback';

export interface DeliverableUser {
  id: string;
  email: string;
  name: string | null;
  timezone?: string | null;
  preferences: unknown;
  userInterests: { category: string }[];
}

export type DeliveryResult = 'sent' | 'empty' | 'failed';

const curation = new ContentCurationService();

const DROP_TOPIC_ASKED = 'drop_topic_asked';
const DAY_MS = 24 * 60 * 60 * 1000;

interface StoredEvent {
  url?: unknown;
  topic?: unknown;
  source?: unknown;
  vote?: unknown;
  reason?: unknown;
}

// What this reader's taps and clicks say: the order of their topics, and a
// topic to offer dropping. Taste is a nicety, so a failure here just means a
// plain issue.
async function readerTaste(userId: string, interests: string[], now: Date) {
  try {
    const events = await prisma.userAnalytics.findMany({
      where: {
        userId,
        eventType: { in: [STORY_CLICK, STORY_VOTE, DROP_TOPIC_ASKED] },
        timestamp: { gte: new Date(now.getTime() - 90 * DAY_MS) },
      },
      select: { eventType: true, eventData: true, timestamp: true },
    });
    const signals: Signal[] = [];
    const notMyTopic: { url: string; topic: string; at: Date }[] = [];
    const asked: { topic: string; at: Date }[] = [];
    for (const e of events) {
      const d = (e.eventData ?? {}) as StoredEvent;
      if (typeof d.topic !== 'string') continue;
      if (e.eventType === DROP_TOPIC_ASKED) {
        asked.push({ topic: d.topic, at: e.timestamp });
        continue;
      }
      if (typeof d.url !== 'string') continue;
      const kind = e.eventType === STORY_CLICK ? 'click' : d.vote === 'up' ? 'up' : 'down';
      signals.push({ url: d.url, topic: d.topic, kind, at: e.timestamp });
      if (kind === 'down' && d.reason === 'not_my_topic') notMyTopic.push({ url: d.url, topic: d.topic, at: e.timestamp });
    }
    return { order: sectionOrder(interests, signals, now), askToDrop: topicToDrop(interests, notMyTopic, asked) };
  } catch (error) {
    console.error('[Delivery] could not read reader taste:', error);
    return { order: interests, askToDrop: null };
  }
}

async function flaggedOutlets(now: Date): Promise<Set<string>> {
  try {
    const reports = await prisma.userAnalytics.findMany({
      where: {
        eventType: STORY_VOTE,
        timestamp: { gte: new Date(now.getTime() - REPORT_WINDOW_DAYS * DAY_MS) },
        eventData: { path: ['reason'], equals: 'low_quality' },
      },
      select: { userId: true, eventData: true, timestamp: true },
    });
    return lowQualityOutlets(
      reports.flatMap((r) => {
        const source = (r.eventData as StoredEvent | null)?.source;
        return typeof source === 'string' && source ? [{ source, userId: r.userId, at: r.timestamp }] : [];
      }),
      now
    );
  } catch (error) {
    console.error('[Delivery] could not read flagged outlets:', error);
    return new Set();
  }
}

// Curates, stores and emails one issue to one user. The issue row is kept only
// if the email actually went out, and an issue with no stories is never sent.
export async function deliverIssue(user: DeliverableUser, opts: { title?: string; now?: Date } = {}): Promise<DeliveryResult> {
  const now = opts.now ?? new Date();
  const title = opts.title ?? 'Your AI Brief';
  const interests = user.userInterests.map((i) => i.category);

  const prefs = readerPrefs(user.preferences);
  // A pause that has run out: this is the first issue back.
  const welcomeBack = prefs.pausedUntil !== null && new Date(prefs.pausedUntil).getTime() <= now.getTime();

  const [taste, demoted] = await Promise.all([readerTaste(user.id, interests, now), flaggedOutlets(now)]);
  const curated = await curation.curateContent(taste.order, now, {
    perSection: storiesPerSection(prefs.length),
    extraStories: prefs.extraStories,
    demoted,
  });
  if (curated.articles.length === 0) return 'empty';

  const issue = await prisma.newsletter.create({
    data: {
      title,
      content: { sections: curated.sections, summary: curated.summary, metadata: curated.metadata } as any,
      summary: curated.summary,
      isPublished: true,
      sections: curated.sections as any,
      metadata: curated.metadata as any,
      tags: curated.metadata.categories,
      subscriptions: { create: { userId: user.id } },
    },
  });

  try {
    // Includes this issue, so the first one a subscriber gets is #1.
    const issueNumber = await prisma.newsletterSubscription.count({ where: { userId: user.id } });
    const email = renderNewsletterEmail(
      { id: issue.id, title, summary: curated.summary, sections: curated.sections },
      {
        baseUrl: process.env.NEXTAUTH_URL || 'http://localhost:3000',
        recipient: { email: user.email, name: user.name },
        frequency: prefs.frequency,
        length: prefs.length,
        welcomeBack,
        askToDrop: taste.askToDrop,
        interests,
        date: now,
        timeZone: user.timezone ?? undefined,
        issueNumber,
      }
    );
    await new SimpleEmailService().sendNewsletter(user.email, email);
  } catch (error) {
    await prisma.newsletter.delete({ where: { id: issue.id } }).catch(() => {});
    await prisma.emailLog
      .create({
        data: {
          to: user.email,
          subject: title,
          status: 'FAILED',
          metadata: { userId: user.id, error: error instanceof Error ? error.message : String(error) },
        },
      })
      .catch((logError) => console.error('[Delivery] could not log failure:', logError));
    return 'failed';
  }

  // The email is out; a logging problem must not turn this into a failure.
  await prisma.emailLog
    .create({
      data: { to: user.email, subject: title, status: 'SENT', metadata: { userId: user.id, newsletterId: issue.id } },
    })
    .catch((logError) => console.error('[Delivery] could not log send:', logError));

  if (taste.askToDrop) {
    // Asked once; three more "Not my topic" taps before we ask again.
    await prisma.userAnalytics
      .create({ data: { userId: user.id, eventType: DROP_TOPIC_ASKED, eventData: { topic: taste.askToDrop } } })
      .catch((error) => console.error('[Delivery] could not record topic ask:', error));
  }

  if (welcomeBack) {
    // Welcome them back only once.
    await prisma.user
      .update({ where: { id: user.id }, data: { preferences: applyPreferenceChange(user.preferences, { resume: true }, now) as any } })
      .catch((error) => console.error('[Delivery] could not clear finished pause:', error));
  }
  return 'sent';
}
