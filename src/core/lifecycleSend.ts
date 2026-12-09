import { prisma } from '@/core/prisma';
import { SimpleEmailService, describeSchedule } from '@/core/simple-email';
import { localHour, nextBriefAt, parsePreferredHour } from '@/core/deliveryTime';
import { isPaused, rawPreferences, readerPrefs } from '@/core/readerPrefs';
import { lifecycleStep, suggestTopics } from '@/core/lifecycle';
import { renderTuneEmail, renderWinBackEmail, renderYoureInEmail } from '@/core/lifecycleEmails';
import { STORY_CLICK } from '@/core/storyClicks';
import { STORY_VOTE, chosenSettings } from '@/core/feedback';

// Sends the lifecycle emails. The decisions live in lifecycle.ts; this file
// only gathers the facts from the database and records what was sent.

const TUNE_SENT = 'tune_sent';
const WINBACK_ASKED = 'winback_asked';
const WINBACK_PAUSED = 'winback_paused';
// Things a reader does that show they still want the brief (opens are counted separately).
const ENGAGEMENT = [STORY_CLICK, STORY_VOTE, 'preferences_changed'];
const INDEFINITE_PAUSE_MS = 100 * 365 * 24 * 60 * 60 * 1000;

const baseUrl = () => process.env.NEXTAUTH_URL || 'http://localhost:3000';

// "You're in 🎉", sent when a reader confirms their address. Never throws:
// a failed welcome must not block the sign-in that triggered it.
export async function sendYoureIn(userId: string, now = new Date()): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { userInterests: true } });
    if (!user || !user.isActive || !user.preferredSendTime) return; // signed in without subscribing
    const prefs = readerPrefs(user.preferences);
    // Topics turned up at signup.
    const more = Object.entries(chosenSettings(user.userInterests)).flatMap(([topic, setting]) => (setting === 'more' ? [topic] : []));
    const email = new SimpleEmailService();
    await email.sendNewsletter(
      user.email,
      renderYoureInEmail({
        baseUrl: baseUrl(),
        recipient: user,
        firstBriefAt: nextBriefAt(user, now),
        timeZone: user.timezone ?? 'UTC',
        schedule: describeSchedule({
          frequency: prefs.frequency,
          preferredSendTime: user.preferredSendTime,
          dayOfWeek: prefs.dayOfWeek,
          dayOfMonth: prefs.dayOfMonth,
          timezone: user.timezone ?? 'UTC',
        }),
        topics: more,
        fromAddress: email.newsletterAddress,
      })
    );
  } catch (error) {
    console.error(`[Lifecycle] could not send "You're in" to ${userId}:`, error);
  }
}

async function lastEngagedAt(userId: string, confirmedAt: Date): Promise<Date> {
  const [event, opened] = await Promise.all([
    prisma.userAnalytics.findFirst({
      where: { userId, eventType: { in: ENGAGEMENT } },
      orderBy: { timestamp: 'desc' },
      select: { timestamp: true },
    }),
    prisma.newsletter.findFirst({
      where: { subscriptions: { some: { userId } }, analytics: { some: { opens: { gt: 0 } } } },
      orderBy: { publishedAt: 'desc' },
      select: { publishedAt: true },
    }),
  ]);
  return new Date(Math.max(confirmedAt.getTime(), event?.timestamp.getTime() ?? 0, opened?.publishedAt.getTime() ?? 0));
}

export interface LifecycleCounts {
  tune: number;
  winback: number;
  pause: number;
  failed: number;
}

// Run hourly, after the briefs. Lifecycle emails go out four hours after a
// reader's brief so the two never land together.
export async function runLifecycle(now = new Date()): Promise<LifecycleCounts> {
  const counts: LifecycleCounts = { tune: 0, winback: 0, pause: 0, failed: 0 };
  const readers = await prisma.user.findMany({
    where: { isActive: true, emailVerified: { not: null }, preferredSendTime: { not: null } },
    select: { id: true, email: true, name: true, timezone: true, preferences: true, preferredSendTime: true, emailVerified: true, userInterests: true },
  });
  const marks = await prisma.userAnalytics.findMany({
    where: { eventType: { in: [TUNE_SENT, WINBACK_ASKED] }, userId: { in: readers.map((r) => r.id) } },
    select: { userId: true, eventType: true, timestamp: true },
  });
  const tuneSent = new Set(marks.filter((m) => m.eventType === TUNE_SENT).map((m) => m.userId));
  const asked = new Map<string, Date>();
  for (const m of marks) {
    if (m.eventType === WINBACK_ASKED && (!asked.has(m.userId) || asked.get(m.userId)! < m.timestamp)) asked.set(m.userId, m.timestamp);
  }

  const email = new SimpleEmailService();
  for (const r of readers) {
    const briefHour = parsePreferredHour(r.preferredSendTime);
    if (briefHour === null) continue;
    const hour = localHour(now, r.timezone);
    // Cheap check first: only the lifecycle hour, or a pending check-in, can lead anywhere.
    if (hour !== (briefHour + 4) % 24 && !asked.has(r.id)) continue;
    try {
      const confirmedAt = r.emailVerified!;
      const engaged = await lastEngagedAt(r.id, confirmedAt);
      const step = lifecycleStep({
        now,
        localHour: hour,
        briefHour,
        paused: isPaused(r.preferences, now),
        confirmedAt,
        tuneSent: tuneSent.has(r.id),
        lastEngagedAt: engaged,
        briefsSinceEngaged: await prisma.newsletterSubscription.count({ where: { userId: r.id, createdAt: { gt: engaged } } }),
        winBackAskedAt: asked.get(r.id) ?? null,
      });
      if (!step) continue;

      if (step === 'tune') {
        const clicks = await prisma.userAnalytics.findMany({ where: { userId: r.id, eventType: STORY_CLICK }, select: { eventData: true } });
        const chosen = r.userInterests.map((i) => i.category); // a row is a topic set by hand
        const suggestions = suggestTopics(
          clicks.flatMap((c) => {
            const d = (c.eventData ?? {}) as { topic?: unknown; url?: unknown };
            return typeof d.topic === 'string' && typeof d.url === 'string' ? [{ topic: d.topic, url: d.url }] : [];
          }),
          chosen
        );
        await email.sendNewsletter(r.email, renderTuneEmail({ baseUrl: baseUrl(), recipient: r, suggestions }));
        await prisma.userAnalytics.create({ data: { userId: r.id, eventType: TUNE_SENT, eventData: { suggestions } } });
      } else if (step === 'winback') {
        await email.sendNewsletter(r.email, renderWinBackEmail({ baseUrl: baseUrl(), recipient: r, frequency: readerPrefs(r.preferences).frequency }));
        await prisma.userAnalytics.create({ data: { userId: r.id, eventType: WINBACK_ASKED } });
      } else {
        // No reply to the check-in: stop sending until the reader turns it back on.
        const preferences = { ...rawPreferences(r.preferences), pausedUntil: new Date(now.getTime() + INDEFINITE_PAUSE_MS).toISOString() };
        await prisma.user.update({ where: { id: r.id }, data: { preferences: preferences as any } });
        await prisma.userAnalytics.create({ data: { userId: r.id, eventType: WINBACK_PAUSED } });
      }
      counts[step]++;
    } catch (error) {
      counts.failed++;
      console.error(`[Lifecycle] reader ${r.id} failed:`, error);
    }
  }
  return counts;
}
