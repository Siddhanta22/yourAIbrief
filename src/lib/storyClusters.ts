import type { NewsletterArticle } from '@/types';

// The same news often arrives from several outlets. We keep one story, led by
// the first outlet to report it, and list the others as "Also covered by".
// How many outlets covered a story also picks the top story.

export interface Coverage {
  source: string;
  url: string;
}

export type Clustered<T> = T & { alsoCoveredBy: Coverage[] };

const SAME_STORY = 0.6;
const WINDOW_MS = 48 * 60 * 60 * 1000;
const NAME_WEIGHT = 3; // OpenAI, GPT-6, xAI: names say more than ordinary words
const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'its', 'are', 'was', 'this', 'that', 'into', 'over', 'after', 'about', 'how', 'why', 'what', 'has', 'have', 'will', 'can', 'says', 'said']);

function stem(word: string): string {
  for (const suffix of ['ing', 'ed', 'es', 's']) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4) return word.slice(0, -suffix.length);
  }
  return word;
}

function weights(title: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const raw of title.split(/[^A-Za-z0-9]+/)) {
    if (!raw) continue;
    const isName = /[A-Z]/.test(raw.slice(1)) || /\d/.test(raw);
    const word = raw.toLowerCase();
    if (!isName && (word.length < 3 || STOPWORDS.has(word))) continue;
    const key = isName ? word : stem(word);
    out.set(key, Math.max(out.get(key) ?? 0, isName ? NAME_WEIGHT : 1));
  }
  return out;
}

function similarity(a: Map<string, number>, b: Map<string, number>): number {
  let shared = 0;
  let total = 0;
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const wa = a.get(key) ?? 0;
    const wb = b.get(key) ?? 0;
    shared += Math.min(wa, wb);
    total += Math.max(wa, wb);
  }
  return total === 0 ? 0 : shared / total;
}

// Returns one story per piece of news, newest first, each with the other
// outlets that covered it. sameAs maps a story to an earlier one Claude judged
// to be the same news; headlines worded alike are merged without it.
export function clusterStories<T extends Pick<NewsletterArticle, 'url' | 'title' | 'source' | 'publishedAt'>>(
  pool: T[],
  sameAs: Map<string, string> = new Map()
): Clustered<T>[] {
  const time = (s: T) => new Date(s.publishedAt).getTime();
  const oldestFirst = [...pool].sort((a, b) => time(a) - time(b));
  const clusters: { lead: T; words: Map<string, number>; others: T[] }[] = [];
  const clusterOf = new Map<string, (typeof clusters)[number]>();
  for (const story of oldestFirst) {
    const words = weights(story.title);
    // Claude's grouping is trusted only across outlets: one outlet rarely
    // writes up the same news twice, so two of its stories are two stories.
    const claimed = clusterOf.get(sameAs.get(story.url) ?? '');
    const home =
      (claimed && claimed.lead.source !== story.source ? claimed : undefined) ??
      clusters.find((c) => time(story) - time(c.lead) <= WINDOW_MS && similarity(c.words, words) >= SAME_STORY);
    if (home) home.others.push(story);
    else clusters.push({ lead: story, words, others: [] });
    clusterOf.set(story.url, home ?? clusters[clusters.length - 1]);
  }
  return clusters
    .map(({ lead, others }) => {
      const seen = new Set([lead.source]);
      const alsoCoveredBy: Coverage[] = [];
      for (const o of others) {
        if (seen.has(o.source)) continue;
        seen.add(o.source);
        alsoCoveredBy.push({ source: o.source, url: o.url });
      }
      return { ...lead, alsoCoveredBy };
    })
    .sort((a, b) => time(b) - time(a));
}
