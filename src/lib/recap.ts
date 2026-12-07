// "Your year in AI": the numbers for one reader's December recap, worked out
// from the issues they were sent.

export interface RecapIssue {
  publishedAt: Date;
  clicks: number; // per-issue click total; includes repeat clicks
  sections: unknown; // Newsletter.sections JSON
}

export interface ReaderRecap {
  year: number;
  briefs: number;
  linksOpened: number;
  topTopic: string | null;
}

const MIN_BRIEFS = 5;
const MIN_MEMBERSHIP_MS = 30 * 24 * 60 * 60 * 1000;

interface StoredArticle {
  title?: unknown;
  url?: unknown;
  source?: unknown;
  category?: unknown;
}

// Each story in an issue with the topic it counts toward. Extra stories sit in
// a "misc" section, where the story's own category is its topic.
function storiesOf(sections: unknown): { article: StoredArticle; topic: string | null }[] {
  if (!Array.isArray(sections)) return [];
  return sections.flatMap((section: { category?: unknown; articles?: unknown }) =>
    Array.isArray(section?.articles)
      ? (section.articles as StoredArticle[]).map((article) => {
          const topic = section.category === 'misc' ? article.category : section.category;
          return { article, topic: typeof topic === 'string' && topic !== 'misc' ? topic : null };
        })
      : []
  );
}

function inYear(issue: RecapIssue, year: number): boolean {
  return new Date(issue.publishedAt).getUTCFullYear() === year;
}

// Null when the reader shouldn't get a recap: too new, or too few briefs to be fun.
export function readerRecap(input: { year: number; now: Date; joinedAt: Date; issues: RecapIssue[] }): ReaderRecap | null {
  const issues = input.issues.filter((i) => inYear(i, input.year));
  if (issues.length < MIN_BRIEFS) return null;
  if (input.now.getTime() - new Date(input.joinedAt).getTime() < MIN_MEMBERSHIP_MS) return null;

  const perTopic = new Map<string, number>();
  for (const issue of issues) {
    for (const { topic } of storiesOf(issue.sections)) {
      if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
    }
  }
  const topTopic = [...perTopic.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

  return {
    year: input.year,
    briefs: issues.length,
    linksOpened: issues.reduce((n, i) => n + (i.clicks ?? 0), 0),
    topTopic,
  };
}

export interface StoryOfTheYear {
  title: string;
  url: string;
  source: string;
  briefs: number; // how many briefs it appeared in
}

// Counts how many briefs each story appeared in this year. Feed it issues a
// page at a time; across all readers it reflects what was big in AI, not one
// reader's topics.
export class StoryTally {
  private stories = new Map<string, StoryOfTheYear & { lastSeen: number }>();

  constructor(private year: number) {}

  add(issues: Pick<RecapIssue, 'publishedAt' | 'sections'>[]): void {
    for (const issue of issues) {
      if (new Date(issue.publishedAt).getUTCFullYear() !== this.year) continue;
      const at = new Date(issue.publishedAt).getTime();
      const seenInThisBrief = new Set<string>();
      for (const { article } of storiesOf(issue.sections)) {
        if (typeof article.url !== 'string' || seenInThisBrief.has(article.url)) continue;
        seenInThisBrief.add(article.url);
        const entry = this.stories.get(article.url) ?? {
          title: String(article.title ?? ''),
          url: article.url,
          source: String(article.source ?? ''),
          briefs: 0,
          lastSeen: at,
        };
        entry.briefs += 1;
        entry.lastSeen = Math.max(entry.lastSeen, at);
        this.stories.set(article.url, entry);
      }
    }
  }

  // Most briefs first; on a tie, the story seen most recently.
  top(limit: number): StoryOfTheYear[] {
    return [...this.stories.values()]
      .sort((a, b) => b.briefs - a.briefs || b.lastSeen - a.lastSeen)
      .slice(0, limit)
      .map(({ lastSeen: _lastSeen, ...story }) => story);
  }
}

export function storiesOfTheYear(issues: Pick<RecapIssue, 'publishedAt' | 'sections'>[], year: number, limit = 5): StoryOfTheYear[] {
  const tally = new StoryTally(year);
  tally.add(issues);
  return tally.top(limit);
}
