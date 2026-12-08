import { prisma } from '@/lib/prisma';
import type { NewsletterArticle } from '@/types';
import { collectStories, pickSections, DEFAULT_PER_SECTION, MIN_SCORE, type CuratedContent, type SectionOptions, type SourceOutcome } from './content-curation';
import { nextSourceHealth } from './sourceHealth';
import { clusterStories } from './storyClusters';
import { SimpleEmailService } from './simple-email';
import { TOPICS } from './topics';

// The story library: every story the hourly job has found, with Claude's notes
// once written. Issues, the homepage preview and the daily pages all read from
// it, so a weekly or monthly reader gets the stories from their whole period.

const DAY_MS = 24 * 60 * 60 * 1000;
const KNOWN_LOOKBACK_MS = 8 * DAY_MS; // feeds are read back 7 days; a day more for clock drift
const KEEP_MS = 90 * DAY_MS;
const READ_CAP = 1500; // a month of stories; clustering compares every pair, so keep it bounded
// The longest reader window (see issueWindow), plus the 2 days within which
// later coverage is still merged into a story, so news already sent stays
// recognisable when another outlet covers it.
const ISSUE_SPAN_MS = 37 * DAY_MS;
const CACHE_TTL_MS = 10 * 60 * 1000;

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

export type LibraryArticle = NewsletterArticle & { categoryLabel: string };

// Reads every source and stores the stories the library doesn't have yet, then
// records how each source fared. Returns how many stories were new.
export async function refreshLibrary(now = new Date()): Promise<number> {
  const knownRows = await prisma.story.findMany({
    where: { publishedAt: { gte: new Date(now.getTime() - KNOWN_LOOKBACK_MS) } },
    select: { key: true },
  });
  const { stories, outcomes } = await collectStories({ now, known: new Set(knownRows.map((r) => r.key)) });

  const { count } = await prisma.story.createMany({
    data: stories.map((s) => ({ ...s, image: s.image ?? null, firstSeenAt: now })),
    skipDuplicates: true,
  });
  recent = null;
  await recordSourceHealth(outcomes, now).catch((error) => console.error('[Library] could not record source health:', error));
  return count;
}

async function recordSourceHealth(outcomes: SourceOutcome[], now: Date): Promise<void> {
  const rows = await prisma.contentSource.findMany();
  const prev = new Map(rows.map((r) => [r.name, r]));
  const next = outcomes.map((o) => ({
    name: o.source,
    ...nextSourceHealth(prev.get(o.source) ?? null, o.ok ? { ok: true } : { ok: false, error: o.error ?? 'unknown error' }, now),
  }));

  // An alert counts as given only once the email is out; otherwise it is tried again next hour.
  const alerting = next.filter((n) => n.alert);
  if (alerting.length > 0) {
    const sent = await new SimpleEmailService()
      .sendAdminNotice(
        alerting.length === 1 ? 'A news source has stopped working' : `${alerting.length} news sources have stopped working`,
        [
          ...alerting.map(({ name, health }) => `${name}: failing since ${health.failingSince?.toISOString()} (${health.failuresInRow} tries in a row). Last error: ${health.lastError}`),
          'Their stories are being skipped. Check the feed addresses in src/lib/content-curation.ts.',
        ]
      )
      .then(() => true)
      .catch((error) => {
        console.error('[Library] could not send the source alert:', error);
        return false;
      });
    if (!sent) for (const n of alerting) n.health.alertedAt = null;
  }

  await Promise.all(
    next.map(({ name, health }) => prisma.contentSource.upsert({ where: { name }, create: { name, ...health }, update: health }))
  );
}

// Stories first seen after seenAfter, newest first, with the same news from
// several outlets merged into one story (see storyClusters).
export async function readLibrary({ seenAfter, withImage = false }: { seenAfter: Date; withImage?: boolean }): Promise<LibraryArticle[]> {
  const rows = await prisma.story.findMany({
    // Junk goes before clustering, so a low-scored first report can't take
    // better coverage of the same news down with it. Unscored stories stay.
    where: {
      firstSeenAt: { gt: seenAfter },
      OR: [{ score: null }, { score: { gte: MIN_SCORE } }],
      ...(withImage ? { image: { not: null } } : {}),
    },
    orderBy: { publishedAt: 'desc' },
    take: READ_CAP,
  });
  const articles: LibraryArticle[] = rows.map((r) => ({
    id: r.url,
    title: r.title,
    summary: r.summary,
    url: r.url,
    source: r.source,
    publishedAt: r.publishedAt,
    firstSeenAt: r.firstSeenAt,
    tags: [],
    relevance: 1,
    category: r.category,
    categoryLabel: TOPIC_LABELS[r.category] ?? r.category,
    image: r.image ?? undefined,
    topic: r.topic,
    section: r.section,
    score: r.score,
    opinion: r.opinion,
    builderWhy: r.builderWhy,
    otherSide: r.otherSide,
  }));
  const sameAs = new Map(rows.filter((r) => r.sameAs).map((r) => [r.url, r.sameAs!]));
  return clusterStories(articles, sameAs);
}

// Stories are kept for 90 days, long enough for any reader's window and for
// a story's votes to still be looked up.
export async function pruneLibrary(now = new Date()): Promise<number> {
  const { count } = await prisma.story.deleteMany({ where: { firstSeenAt: { lt: new Date(now.getTime() - KEEP_MS) } } });
  return count;
}

// Every story an issue could hold, read and clustered once and shared by all
// the sends in a run and the homepage preview. Cleared when new stories arrive.
let recent: { at: number; articles: LibraryArticle[] } | null = null;

async function recentStories(now: Date): Promise<LibraryArticle[]> {
  if (recent && now.getTime() - recent.at < CACHE_TTL_MS && now.getTime() >= recent.at) return recent.articles;
  // Images stay required until the new email (which shows them only on lead stories).
  const articles = await readLibrary({ seenAfter: new Date(now.getTime() - ISSUE_SPAN_MS), withImage: true });
  recent = { at: now.getTime(), articles };
  return articles;
}

export class ContentCurationService {
  // Homepage preview: one page of the last week's stories.
  async fetchContent(page = 1, pageSize = 6): Promise<{ articles: NewsletterArticle[]; totalResults: number }> {
    const now = new Date();
    const weekAgo = now.getTime() - 7 * DAY_MS;
    const articles = (await recentStories(now)).filter((a) => new Date(a.firstSeenAt ?? a.publishedAt).getTime() > weekAgo);
    const start = (page - 1) * pageSize;
    return { articles: articles.slice(start, start + pageSize), totalResults: articles.length };
  }

  // One issue for one reader: the stories from their window (opts.since, applied
  // by pickSections), shaped by their length and extra-stories settings.
  async curateContent(
    userInterests: string[] = [],
    now = new Date(),
    opts: SectionOptions = { since: new Date(now.getTime() - DAY_MS), perSection: DEFAULT_PER_SECTION, extraStories: true }
  ): Promise<CuratedContent> {
    const sections = pickSections(await recentStories(now), userInterests, opts);
    const articles = sections.flatMap((s) => s.articles);
    return {
      articles,
      sections,
      summary: `${articles.length} curated stories across ${sections.length} sections: ${sections.map((s) => s.title).join(', ')}.`,
      metadata: {
        totalArticles: articles.length,
        sources: [...new Set(articles.map((a) => a.source))],
        categories: sections.map((s) => s.category),
        publishedAt: now,
      },
    };
  }
}
