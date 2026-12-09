import { prisma } from './prisma';
import { buildUnsubscribeUrl } from './signedLinks';
import { applyPreferenceChange, isPaused, readerPrefs, type PreferenceChange } from './readerPrefs';
import { SETTING_WEIGHT, type TopicSetting } from './feedback';
import { readerTaste } from './readerTaste';
import { nextBriefAt, parsePreferredHour } from './deliveryTime';
import { isKnownTimezone } from './subscribeInput';

// A reader's settings as the Your brief page shows them, and saving changes
// to them. The routes decide who may do what; this only reads and writes.

export async function readerByEmail(email: string) {
  return prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, include: { userInterests: true } });
}

export type StoredReader = NonNullable<Awaited<ReturnType<typeof readerByEmail>>>;

export const PAST_BRIEFS = 10;
export const MAX_PAST_BRIEFS = 60;

// The briefs we sent them, newest first, each by its lead headline.
async function pastBriefs(userId: string, take: number) {
  const rows = await prisma.newsletterSubscription.findMany({
    where: { userId },
    include: { newsletter: { select: { id: true, title: true, sections: true, publishedAt: true } } },
    orderBy: { createdAt: 'desc' },
    take: take + 1,
  });
  const briefs = rows.slice(0, take).map(({ newsletter: n }) => {
    const sections = Array.isArray(n.sections) ? (n.sections as { articles?: { title?: string }[] }[]) : [];
    const lead = sections.find((s) => s.articles?.length)?.articles?.[0]?.title;
    return { id: n.id, lead: lead ?? n.title, sentAt: n.publishedAt.toISOString() };
  });
  return { briefs, more: rows.length > take };
}

// Each topic's setting, whether the reader chose it, and which way their
// votes have nudged it (for the "Tuned from your votes" note).
export async function readerView(user: StoredReader, opts: { past?: number } = {}) {
  const now = new Date();
  const prefs = readerPrefs(user.preferences);
  const { taste } = await readerTaste(user, { level: prefs.level, now });
  const paused = isPaused(user.preferences, now);
  // The page's headline: 'none' is someone who signed in but never finished signing up.
  const state = !user.preferredSendTime ? 'none' : !user.isActive ? 'off' : paused ? 'paused' : 'on';
  return {
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    state: state as 'none' | 'off' | 'paused' | 'on',
    nextBriefAt: state === 'on' ? (nextBriefAt(user, now)?.toISOString() ?? null) : null,
    topics: Object.fromEntries(
      Object.entries(taste).map(([id, t]) => [id, { setting: t.setting, byHand: t.byHand, tuned: t.byHand || t.weight === 0 ? null : t.weight > 0 ? 'up' : 'down' }])
    ),
    preferredSendTime: `${String(parsePreferredHour(user.preferredSendTime) ?? 8).padStart(2, '0')}:00`, // the hour it really goes out
    timezone: user.timezone && isKnownTimezone(user.timezone) ? user.timezone : 'UTC',
    ...prefs,
    pausedUntil: paused ? prefs.pausedUntil : null,
    unsubscribeUrl: buildUnsubscribeUrl(process.env.NEXTAUTH_URL || 'http://localhost:3000', user.email),
    past: await pastBriefs(user.id, Math.min(opts.past ?? PAST_BRIEFS, MAX_PAST_BRIEFS)),
  };
}

export type ReaderView = Awaited<ReturnType<typeof readerView>>;

export interface ReaderChange {
  change?: PreferenceChange;
  topicSettings?: Record<string, TopicSetting>;
  preferredSendTime?: string;
  timezone?: string;
  name?: string;
}

// Throws PreferenceError when the change itself makes no sense (every section off, say).
export async function saveReader(user: StoredReader, { change, topicSettings, preferredSendTime, timezone, name }: ReaderChange): Promise<void> {
  const preferences = change ? applyPreferenceChange(user.preferences, change, new Date()) : undefined;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        ...(preferences ? { preferences: preferences as object } : {}),
        ...(preferredSendTime ? { preferredSendTime } : {}),
        ...(timezone ? { timezone } : {}),
        ...(name !== undefined ? { name: name || null } : {}),
      },
    });
    // Topics the reader sets by hand: theirs from then on, whatever their votes say.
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
    .create({ data: { userId: user.id, eventType: 'preferences_changed', eventData: { change: change ?? null, topicSettings: topicSettings ?? null } as object } })
    .catch(() => {});
}
