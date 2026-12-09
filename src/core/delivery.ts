import { prisma } from '@/core/prisma';
import { ContentCurationService } from '@/core/libraryStore';
import { issueWindowStart } from '@/core/issueWindow';
import { SimpleEmailService } from '@/core/simple-email';
import { renderNewsletterEmail } from '@/core/newsletterEmail';
import { applyPreferenceChange, readerPrefs, shownSections } from '@/core/readerPrefs';
import { STORY_CLICK } from '@/core/storyClicks';
import { milestone, type Milestone } from '@/core/lifecycle';
import { readyExtras, readyNotes, type ReadyNote } from '@/core/storyNoteStore';
import { boxesFor, bubbleDue, extrasForLevel, numberOfTheDay } from '@/core/extras';
import type { IssueBoxes } from '@/core/newsletterEmail';
import { isKnownTimezone } from '@/core/subscribeInput';
import { bestSummary } from '@/core/storyNotes';
import { BUBBLE, isNews, isStoryTopicId } from '@/core/taxonomy';
import { REPORT_WINDOW_DAYS, STORY_VOTE, lowQualityOutlets } from '@/core/feedback';
import { readerTaste, recordOfferAsked } from '@/core/readerTaste';

export interface DeliverableUser {
  id: string;
  email: string;
  name: string | null;
  timezone?: string | null;
  preferences: unknown;
  userInterests: { category: string; weight: number }[];
  createdAt: Date;
  emailVerified: Date | null;
  lastSentAt: Date | null; // the last brief before this one: the issue covers what came after it
}

export type DeliveryResult = 'sent' | 'empty' | 'failed';

const curation = new ContentCurationService();

const ANNIVERSARY_SHOWN = 'anniversary_shown';
const DAY_MS = 24 * 60 * 60 * 1000;

interface StoredEvent {
  url?: unknown;
  topic?: unknown;
  source?: unknown;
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
      if (isStoryTopicId(d.topic)) topics.set(d.topic, (topics.get(d.topic) ?? 0) + 1);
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

  const prefs = readerPrefs(user.preferences);
  // A pause that has run out: this is the first issue back.
  const welcomeBack = prefs.pausedUntil !== null && new Date(prefs.pausedUntil).getTime() <= now.getTime();

  const timeZone = user.timezone && isKnownTimezone(user.timezone) ? user.timezone : 'UTC';
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long', timeZone });

  const [demoted, allExtras, { taste, offer }] = await Promise.all([
    flaggedOutlets(now),
    readyExtras(now).catch((error) => {
      console.error('[Delivery] could not read extras:', error);
      return null;
    }),
    readerTaste(user, { level: prefs.level, now }),
  ]);
  const extras = extrasForLevel(allExtras, prefs.level);
  const turnedDown = Object.entries(taste).filter(([, t]) => t.byHand && t.setting === 'less').map(([topic]) => topic);
  const curated = await curation.curateContent(now, {
    since: opts.since ?? issueWindowStart({ lastSentAt: user.lastSentAt, pausedUntil: prefs.pausedUntil, now }),
    now,
    frequency: prefs.frequency,
    length: prefs.length,
    level: prefs.level,
    sections: shownSections(prefs),
    topicWeights: Object.fromEntries(Object.entries(taste).map(([topic, t]) => [topic, t.weight])),
    bubble: bubbleDue(prefs.frequency, weekday) ? turnedDown : [],
    demoted,
    tryThis: extras?.tool,
  });
  // Try This alone is not an issue: there has to be news.
  if (!curated.sections.some(isNews)) return 'empty';

  // Claude's notes, where they're ready; newer stories keep the source's summary.
  const notes = await readyNotes(curated.articles.map((a) => a.url)).catch((error) => {
    console.error('[Delivery] could not read story notes:', error);
    return new Map<string, ReadyNote>();
  });
  for (const section of curated.sections) {
    if (!isNews(section)) continue; // the tool's own words, not its story's
    section.articles = section.articles.map((a) => {
      const note = notes.get(a.url);
      if (!note) return a;
      const why = prefs.level === 'builder' ? note.builderWhy ?? note.whyItMatters : note.whyItMatters;
      return { ...a, whyItMatters: why, summary: bestSummary(a.summary ?? '', note.summary), figure: note.figure };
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
    const boxes: IssueBoxes = {};
    const number = numberOfTheDay(curated.sections.filter(isNews).flatMap((s) => s.articles));
    const bubble = curated.sections.some((s) => s.id === BUBBLE);
    for (const kind of boxesFor({ frequency: prefs.frequency, weekday, extras, number: !!number, bubble })) {
      if (kind === 'number') boxes.number = number!;
      if (kind === 'term') boxes.term = extras!.term!;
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
        milestone: marked.milestone,
        readSoFar: marked.readSoFar,
        boxes,
        offer,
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

  if (offer) await recordOfferAsked(user.id, offer).catch((error) => console.error('[Delivery] could not record the offer:', error));

  if (marked.milestone?.kind === 'anniversary') {
    await prisma.userAnalytics
      .create({ data: { userId: user.id, eventType: ANNIVERSARY_SHOWN, eventData: { years: marked.milestone.years } } })
      .catch((error) => console.error('[Delivery] could not record anniversary:', error));
  }

  if (welcomeBack) {
    // Welcome them back only once.
    await prisma.user
      .update({ where: { id: user.id }, data: { preferences: applyPreferenceChange(user.preferences, { resume: true }, now) as any } })
      .catch((error) => console.error('[Delivery] could not clear finished pause:', error));
  }
  return 'sent';
}
