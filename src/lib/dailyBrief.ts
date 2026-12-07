import { bestSummary } from './storyNotes';

// The public "Today in AI" page: each UTC day's top stories across every
// topic, with Claude's lines where they're ready. Saved hourly, so a day's page
// stays the same after the news moves on.

export interface DailyStory {
  url: string;
  title: string;
  summary: string;
  source: string;
  category: string;
  publishedAt: string; // ISO
  whyItMatters: string | null;
  alsoCoveredBy: { source: string; url: string }[];
}

const MAX_STORIES = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Links go straight onto a public page, so only web addresses are kept: a feed
// could carry a javascript: link.
function isWebLink(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

const rank = (a: DailyStory, b: DailyStory) =>
  b.alsoCoveredBy.length - a.alsoCoveredBy.length || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

export function dailyStories(
  pool: {
    url: string;
    title: string;
    summary: string;
    source: string;
    category: string;
    publishedAt: Date | string;
    alsoCoveredBy?: { source: string; url: string }[];
  }[],
  day: string,
  notes: Map<string, { whyItMatters: string | null; summary: string | null }>
): DailyStory[] {
  const start = Date.parse(`${day}T00:00:00Z`);
  const time = (s: { publishedAt: Date | string }) => new Date(s.publishedAt).getTime();
  return pool
    .filter((s) => time(s) >= start && time(s) < start + DAY_MS && isWebLink(s.url))
    .sort((a, b) => (b.alsoCoveredBy?.length ?? 0) - (a.alsoCoveredBy?.length ?? 0) || time(b) - time(a))
    .slice(0, MAX_STORIES)
    .map((s) => {
      const note = notes.get(s.url);
      return {
        url: s.url,
        title: s.title,
        summary: bestSummary(s.summary ?? '', note?.summary ?? null),
        source: s.source,
        category: s.category,
        publishedAt: new Date(s.publishedAt).toISOString(),
        whyItMatters: note?.whyItMatters ?? null,
        alsoCoveredBy: (s.alsoCoveredBy ?? []).filter((o) => isWebLink(o.url)),
      };
    });
}

// A day's page only grows: the pool holds only each feed's newest items, and
// a feed can fail for an hour, so stories already saved are kept. Fresh copies
// refresh coverage, and a saved Claude line is kept until a fresh one exists.
export function mergeDay(saved: DailyStory[], fresh: DailyStory[]): DailyStory[] {
  const byUrl = new Map(saved.map((s) => [s.url, s]));
  for (const f of fresh) {
    const old = byUrl.get(f.url);
    byUrl.set(f.url, old ? { ...f, whyItMatters: f.whyItMatters ?? old.whyItMatters } : f);
  }
  return [...byUrl.values()].sort(rank).slice(0, MAX_STORIES);
}

// A day from a URL, if it is a real date written YYYY-MM-DD.
export function briefDay(text: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text ? text : null;
}
