import { bestSummary } from './storyNotes';
import { STORY_TOPICS } from './taxonomy';

// The public "Today in AI" page: each UTC day's top stories across every
// topic, with Claude's lines where they're ready. Saved hourly, so a day's page
// stays the same after the news moves on.

export interface DailyStory {
  url: string;
  title: string;
  summary: string;
  source: string;
  topic?: string; // missing on days saved before stories had the brief's topics
  publishedAt: string; // ISO
  whyItMatters: string | null;
  alsoCoveredBy: { source: string; url: string }[];
  // Saved since the edition (PR3b); missing on older days.
  builderWhy?: string | null; // "why it matters" for builders
  section?: string; // see taxonomy STORY_SECTIONS
  image?: string | null;
  otherSide?: string | null; // opinion pieces only, shown "written by AI"
  figure?: { value: string; label: string } | null; // for the number box
}

type Note = {
  whyItMatters: string | null;
  summary: string | null;
  builderWhy?: string | null;
  figure?: { value: string; label: string } | null;
};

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
    topic: string;
    publishedAt: Date | string;
    alsoCoveredBy?: { source: string; url: string }[];
    section?: string;
    image?: string | null;
    opinion?: boolean;
    otherSide?: string | null;
  }[],
  day: string,
  notes: Map<string, Note>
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
        topic: s.topic,
        publishedAt: new Date(s.publishedAt).toISOString(),
        whyItMatters: note?.whyItMatters ?? null,
        alsoCoveredBy: (s.alsoCoveredBy ?? []).filter((o) => isWebLink(o.url)),
        builderWhy: note?.builderWhy ?? null,
        section: s.section,
        image: s.image && isWebLink(s.image) ? s.image : null,
        otherSide: s.opinion ? s.otherSide ?? null : null,
        figure: note?.figure ?? null,
      };
    });
}

// The topics a day's stories are filed under, in the brief's topic order.
export function dayTopics(stories: Pick<DailyStory, 'topic'>[]): { id: string; label: string }[] {
  return STORY_TOPICS.filter((t) => stories.some((s) => s.topic === t.id)).map((t) => ({ id: t.id, label: t.label }));
}

// A day's page only grows: the pool holds only each feed's newest items, and
// a feed can fail for an hour, so stories already saved are kept. Fresh copies
// refresh coverage, and a saved Claude line is kept until a fresh one exists.
export function mergeDay(saved: DailyStory[], fresh: DailyStory[]): DailyStory[] {
  const byUrl = new Map(saved.map((s) => [s.url, s]));
  for (const f of fresh) {
    const old = byUrl.get(f.url);
    byUrl.set(
      f.url,
      old
        ? {
            ...f,
            whyItMatters: f.whyItMatters ?? old.whyItMatters,
            builderWhy: f.builderWhy ?? old.builderWhy ?? null,
            figure: f.figure ?? old.figure ?? null,
          }
        : f
    );
  }
  return [...byUrl.values()].sort(rank).slice(0, MAX_STORIES);
}

// A day from a URL, if it is a real date written YYYY-MM-DD.
export function briefDay(text: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text ? text : null;
}
