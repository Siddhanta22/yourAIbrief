import { prisma } from '@/lib/prisma';
import { ContentCurationService } from '@/lib/libraryStore';
import { issueWindowStart } from '@/lib/issueWindow';
import { SimpleEmailService } from '@/lib/simple-email';
import { renderNewsletterEmail } from '@/lib/newsletterEmail';
import { applyPreferenceChange, readerPrefs, storiesPerSection } from '@/lib/readerPrefs';
import { STORY_CLICK } from '@/lib/storyClicks';
import { milestone, type Milestone } from '@/lib/lifecycle';
import { readyExtras, readyNotes, type ReadyNote } from '@/lib/storyNoteStore';
import { boxesFor, numberOfTheDay } from '@/lib/extras';
import type { IssueBoxes } from '@/lib/newsletterEmail';
import { isKnownTimezone } from '@/lib/subscribeInput';
import { bestSummary } from '@/lib/storyNotes';
import { REPORT_WINDOW_DAYS, STORY_VOTE, lowQualityOutlets, sectionOrder, topicToDrop, type Signal } from '@/lib/feedback';

export interface DeliverableUser {
  id: string;
  email: string;
  name: string | null;
  timezone?: string | null;
  preferences: unknown;
  userInterests: { category: string }[];
  createdAt: Date;
  emailVerified: Date | null;
  lastSentAt: Date | null; // the last brief before this one: the issue covers what came after it
}

export type DeliveryResult = 'sent' | 'empty' | 'failed';

const curation = new ContentCurationService();

const DROP_TOPIC_ASKED = 'drop_topic_asked';
const ANNIVERSARY_SHOWN = 'anniversary_shown';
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

// A banner for milestone issues, plus what the reader has read so far for the
// #10/#50/#100 ones. Like taste, a failure only means no banner.
async function milestoneFor(user: DeliverableUser, issueNumber: number, now: Date) {
  try {
    const shown = await prisma.userAnalytics.findMany({
      where: { userId: user.id, eventType: ANNIVERSARY_SHOWN },
      select: { eventData: true },
    });
    const m = milestone({
      issueNumber,
      joinedAt: user.emailVerified ?? user.createdAt,
      now,
      anniversariesShown: shown.map((e) => Number((e.eventData as { years?: unknown } | null)?.years)),
    });
    if (m?.kind !== 'issue') return { milestone: m, readSoFar: undefined };
    const clicks = await prisma.userAnalytics.findMany({
      where: { userId: user.id, eventType: STORY_CLICK },
      select: { eventData: true },
    });
    const urls = new Set<string>();
    const topics = new Map<string, number>();
    for (const c of clicks) {
      const d = (c.eventData ?? {}) as StoredEvent;
      if (typeof d.url !== 'string' || urls.has(d.url)) continue;
      urls.add(d.url);
      if (typeof d.topic === 'string' && d.topic !== 'misc') topics.set(d.topic, (topics.get(d.topic) ?? 0) + 1);
    }
    const topTopic = [...topics].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    return { milestone: m, readSoFar: { stories: urls.size, topTopic } };
  } catch (error) {
    console.error('[Delivery] could not work out milestone:', error);
    return { milestone: null as Milestone | null, readSoFar: undefined };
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
// opts.since overrides the reader's window, for a send outside their schedule.
export async function deliverIssue(user: DeliverableUser, opts: { title?: string; now?: Date; since?: Date } = {}): Promise<DeliveryResult> {
  const now = opts.now ?? new Date();
  const title = opts.title ?? 'Your AI Brief';
  const interests = user.userInterests.map((i) => i.category);

  const prefs = readerPrefs(user.preferences);
  // A pause that has run out: this is the first issue back.
  const welcomeBack = prefs.pausedUntil !== null && new Date(prefs.pausedUntil).getTime() <= now.getTime();

  const [taste, demoted] = await Promise.all([readerTaste(user.id, interests, now), flaggedOutlets(now)]);
  const curated = await curation.curateContent(taste.order, now, {
    since: opts.since ?? issueWindowStart({ lastSentAt: user.lastSentAt, pausedUntil: prefs.pausedUntil, now }),
    perSection: storiesPerSection(prefs.length),
    extraStories: prefs.extraStories,
    demoted,
  });
  if (curated.articles.length === 0) return 'empty';

  // Claude's notes, where they're ready; newer stories keep the source's summary.
  const [notes, extras] = await Promise.all([
    readyNotes(curated.articles.map((a) => a.url)).catch((error) => {
      console.error('[Delivery] could not read story notes:', error);
      return new Map<string, ReadyNote>();
    }),
    readyExtras(now).catch((error) => {
      console.error('[Delivery] could not read extras:', error);
      return null;
    }),
  ]);
  for (const section of curated.sections) {
    section.articles = section.articles.map((a) => {
      const note = notes.get(a.url);
      if (!note) return a;
      return { ...a, whyItMatters: note.whyItMatters, summary: bestSummary(a.summary ?? '', note.summary), figure: note.figure };
    });
  }
  curated.articles = curated.sections.flatMap((s) => s.articles);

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

  let marked: Awaited<ReturnType<typeof milestoneFor>> = { milestone: null, readSoFar: undefined };
  try {
    // Includes this issue, so the first one a subscriber gets is #1.
    const issueNumber = await prisma.newsletterSubscription.count({ where: { userId: user.id } });
    marked = await milestoneFor(user, issueNumber, now);
    const timeZone = user.timezone && isKnownTimezone(user.timezone) ? user.timezone : 'UTC';
    const weekday = now.toLocaleDateString('en-US', { weekday: 'long', timeZone });
    const boxes: IssueBoxes = {};
    const number = numberOfTheDay(curated.articles);
    if (number) boxes.number = number;
    for (const kind of boxesFor({ frequency: prefs.frequency, weekday, extras })) {
      if (kind === 'term') boxes.term = extras!.term!;
      if (kind === 'tool') boxes.tool = extras!.tool!;
      if (kind === 'quiz') boxes.quiz = { id: extras!.id, title: prefs.frequency === 'daily' ? 'Friday quiz' : 'Weekly quiz', questions: extras!.quiz! };
    }
    const email = renderNewsletterEmail(
      { id: issue.id, title, summary: curated.summary, sections: curated.sections },
      {
        baseUrl: process.env.NEXTAUTH_URL || 'http://localhost:3000',
        recipient: { email: user.email, name: user.name },
        frequency: prefs.frequency,
        length: prefs.length,
        welcomeBack,
        askToDrop: taste.askToDrop,
        milestone: marked.milestone,
        readSoFar: marked.readSoFar,
        boxes,
        interests,
        date: now,
        timeZone: user.timezone ?? undefined,
        issueNumber,
      }
    );
    // Kept for "View in browser"; a failure here must not stop the send.
    await prisma.newsletter
      .update({ where: { id: issue.id }, data: { html: email.html } })
      .catch((error) => console.error('[Delivery] could not keep the web copy:', error));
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

  if (marked.milestone?.kind === 'anniversary') {
    await prisma.userAnalytics
      .create({ data: { userId: user.id, eventType: ANNIVERSARY_SHOWN, eventData: { years: marked.milestone.years } } })
      .catch((error) => console.error('[Delivery] could not record anniversary:', error));
  }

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
