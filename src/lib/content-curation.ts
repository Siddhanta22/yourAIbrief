import { NewsletterArticle, NewsletterSection } from '@/types';
import { categorizeArticle, isAboutAI } from './categorize';
import { parseFeed, toPlainText, truncate, SUMMARY_MAX, type FeedItem } from './feeds';
import { TOPICS } from './topics';
import { clusterStories } from './storyClusters';
import { sameAsMap } from './storyNoteStore';

export interface FeedSource {
  name: string;
  url: string;
}

// AI sections of outlets and lab blogs. Their editors already chose AI
// stories, so these items skip the AI-relevance filter.
export const FEEDS: FeedSource[] = [
  { name: 'TechCrunch', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { name: 'Ars Technica', url: 'https://arstechnica.com/ai/feed/' },
  { name: 'MIT Technology Review', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed' },
  { name: 'Wired', url: 'https://www.wired.com/feed/tag/ai/latest/rss' },
  { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
  { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
  { name: 'Google AI', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
];

// Hacker News stories need this many points to count: the votes are the quality filter.
const HN_MIN_POINTS = 150;
const HN_SKIPPED_HOSTS = ['twitter.com', 'x.com'];
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PER_FEED = 15;
const HN_MAX_STORIES = 30;
const FETCH_TIMEOUT_MS = 5000;
// Filling images and summaries from article pages stops after this long, so a
// cold pool build fits inside a serverless request. Unfilled stories without
// an image are left out.
const PAGE_PHASE_BUDGET_MS = 10_000;
const PAGE_FETCH_CONCURRENCY = 12;
// Open Graph tags sit in the page head; feeds can carry years of history.
const MAX_PAGE_BYTES = 512 * 1024;
const MAX_FEED_BYTES = 10 * 1024 * 1024;
const USER_AGENT = 'ai-newsletter-bot/1.0';

// Deals and paid placements that AI sections of outlets carry alongside news.
const PROMO_PATTERNS: RegExp[] = [
  /^\(PR\)/i,
  /\bsponsored\b/i,
  /\bpromo code\b/i,
  /\bdiscount code\b/i,
  /\breg\.?\s*\$\d/i,
  /\d+%\s*off\b/i,
  /\$\d+\s*off\b/i,
  /\bbest (?:\w+ )?deals?\b/i,
  /\bfree shipping\b/i,
  /\bpress release\b/i,
];

function isPromo(c: { title: string; summary: string }): boolean {
  const text = `${c.title} ${c.summary}`;
  return PROMO_PATTERNS.some((rx) => rx.test(text));
}

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

type PoolArticle = NewsletterArticle & { categoryLabel: string };
type Candidate = FeedItem & { source: string };

// The first maxBytes of a text response. Binary responses (PDFs, videos) are
// refused rather than downloaded.
async function getText(fetchFn: typeof fetch, url: string, maxBytes: number, deadline?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const res = await fetchFn(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: deadline ? AbortSignal.any([timeout, deadline]) : timeout,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (type && !/text\/|xml|json/i.test(type)) {
    await res.body?.cancel();
    throw new Error(`not text: ${type}`);
  }
  if (!res.body) return res.text();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  while (bytes < maxBytes) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

// The same article linked two ways (www, trailing slash, tracking parameters)
// gets one key.
function dedupeKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return url;
  }
}

async function fromFeed(fetchFn: typeof fetch, feed: FeedSource, now: Date): Promise<Candidate[]> {
  const items = await parseFeed(await getText(fetchFn, feed.url, MAX_FEED_BYTES));
  return items
    .filter((i) => now.getTime() - i.publishedAt.getTime() < MAX_AGE_MS)
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, MAX_PER_FEED)
    .map((i) => ({ ...i, source: feed.name }));
}

// Stories are named after the outlet when it is one of the feeds, else its host.
async function fromHackerNews(fetchFn: typeof fetch, now: Date, feeds: FeedSource[]): Promise<Candidate[]> {
  const since = Math.floor((now.getTime() - MAX_AGE_MS) / 1000);
  const url = `https://hn.algolia.com/api/v1/search_by_date?tags=story&query=AI&hitsPerPage=${HN_MAX_STORIES}&numericFilters=points>=${HN_MIN_POINTS},created_at_i>${since}`;
  type Hit = { title?: unknown; url?: unknown; points?: number; created_at?: string };
  const { hits = [] } = JSON.parse(await getText(fetchFn, url, MAX_FEED_BYTES)) as { hits?: Hit[] };
  const stories: Candidate[] = [];
  for (const h of hits) {
    if (typeof h.url !== 'string' || typeof h.title !== 'string' || (h.points ?? 0) < HN_MIN_POINTS) continue;
    const host = hostOf(h.url);
    const publishedAt = new Date(h.created_at ?? '');
    if (!host || HN_SKIPPED_HOSTS.includes(host) || Number.isNaN(publishedAt.getTime())) continue;
    if (!isAboutAI({ title: h.title })) continue;
    const source = feeds.find((f) => hostOf(f.url) === host)?.name ?? host;
    stories.push({ title: h.title, url: h.url, summary: '', publishedAt, image: undefined, source });
  }
  return stories;
}

function metaContent(html: string, keys: string[]): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)=(["'])(.*?)\1/i)?.[2]?.toLowerCase();
    if (key && keys.includes(key)) {
      const content = tag.match(/\bcontent=(["'])(.*?)\1/i)?.[2];
      if (content) return toPlainText(content);
    }
  }
  return undefined;
}

// Fill a missing image or summary from the article page's Open Graph tags.
async function withPageMeta(fetchFn: typeof fetch, c: Candidate, deadline: AbortSignal): Promise<Candidate> {
  if (c.image && c.summary) return c;
  let html: string;
  try {
    html = await getText(fetchFn, c.url, MAX_PAGE_BYTES, deadline);
  } catch {
    return c;
  }
  let image = c.image;
  if (!image) {
    const found = metaContent(html, ['og:image', 'twitter:image']);
    try {
      image = found ? new URL(found, c.url).toString() : undefined;
    } catch {
      image = undefined;
    }
  }
  const summary = c.summary || truncate(metaContent(html, ['og:description', 'description', 'twitter:description']) ?? '', SUMMARY_MAX);
  return { ...c, image, summary };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

function toPoolArticle(c: Candidate): PoolArticle {
  const category = categorizeArticle({ title: c.title, description: c.summary });
  return {
    id: c.url,
    title: c.title,
    summary: c.summary,
    url: c.url,
    source: c.source,
    publishedAt: c.publishedAt,
    tags: [],
    relevance: 1,
    category,
    categoryLabel: TOPIC_LABELS[category],
    image: c.image,
  };
}

// Every story from the last week across the feeds and Hacker News, deduplicated,
// with an image, newest first. A source that fails is skipped, not fatal.
export async function buildArticlePool({
  fetch: fetchFn = fetch,
  now = new Date(),
  feeds = FEEDS,
}: { fetch?: typeof fetch; now?: Date; feeds?: FeedSource[] } = {}): Promise<PoolArticle[]> {
  const sources = [
    ...feeds.map((f) => ({ name: f.name, load: () => fromFeed(fetchFn, f, now) })),
    { name: 'Hacker News', load: () => fromHackerNews(fetchFn, now, feeds) },
  ];
  const settled = await Promise.allSettled(sources.map((s) => s.load()));

  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  settled.forEach((result, i) => {
    if (result.status === 'rejected') {
      console.error(`[Feeds] ${sources[i].name} failed:`, result.reason?.message ?? result.reason);
      return;
    }
    for (const c of result.value) {
      const key = dedupeKey(c.url);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(c);
    }
  });

  const deadline = AbortSignal.timeout(PAGE_PHASE_BUDGET_MS);
  const filled = await mapLimit(candidates, PAGE_FETCH_CONCURRENCY, (c) => withPageMeta(fetchFn, c, deadline));
  return filled
    .filter((c) => c.image && !isPromo(c))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .map(toPoolArticle);
}

// Fetched at most once per TTL per warm instance and shared by the homepage
// preview and every send.
const POOL_TTL_MS = 15 * 60 * 1000;
let pool: { articles: PoolArticle[]; fetchedAt: number } | null = null;

// The same news from several outlets is merged into one story (see storyClusters).
export async function getArticlePool(): Promise<PoolArticle[]> {
  if (pool && Date.now() - pool.fetchedAt < POOL_TTL_MS) return pool.articles;
  const fresh = await buildArticlePool();
  const sameAs = await sameAsMap(fresh.map((a) => a.url)).catch((error) => {
    console.error('[Feeds] could not read same-news groups:', error);
    return new Map<string, string>();
  });
  const articles = clusterStories(fresh, sameAs);
  // Don't cache an empty result: a failed fetch should be retried on the next call.
  if (articles.length > 0) pool = { articles, fetchedAt: Date.now() };
  return articles;
}

export interface CuratedContent {
  articles: NewsletterArticle[];
  sections: NewsletterSection[];
  summary: string;
  metadata: {
    totalArticles: number;
    sources: string[];
    categories: string[];
    publishedAt: Date;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_PER_SECTION = 5;

export interface SectionOptions {
  perSection: number;
  extraStories: boolean; // add a closing section of the best stories outside the reader's topics
  demoted?: Set<string>; // outlets readers flagged as low quality: their stories go last
}

// A section per chosen topic (stories from the last 2 days), then, if wanted,
// a section of the best remaining AI stories from the last week.
export function pickSections(pool: NewsletterArticle[], userInterests: string[], now: Date, opts: SectionOptions): NewsletterSection[] {
  const used = new Set<string>();
  const sections: NewsletterSection[] = [];
  const age = (a: NewsletterArticle) => now.getTime() - new Date(a.publishedAt).getTime();
  if (opts.demoted?.size) {
    const demoted = opts.demoted;
    pool = [...pool.filter((a) => !demoted.has(a.source)), ...pool.filter((a) => demoted.has(a.source))];
  }

  for (const topic of userInterests) {
    if (!TOPIC_LABELS[topic]) continue;
    const picked = pool.filter((a) => a.category === topic && !used.has(a.url) && age(a) < 2 * DAY_MS).slice(0, opts.perSection);
    if (picked.length === 0) continue;
    picked.forEach((a) => used.add(a.url));
    sections.push({
      id: topic,
      title: TOPIC_LABELS[topic],
      description: TOPIC_DESCRIPTIONS[topic] ?? '',
      articles: picked,
      category: topic,
      order: sections.length,
    });
  }

  if (opts.extraStories) {
    const more = pool.filter((a) => !used.has(a.url) && age(a) < 7 * DAY_MS).slice(0, opts.perSection);
    if (more.length > 0) {
      sections.push({
        id: 'whats-popping',
        title: 'What’s Popping in AI?',
        description: 'Other stories worth your time from across the AI world.',
        articles: more,
        category: 'misc',
        order: sections.length,
      });
    }
  }
  return sections;
}

export class ContentCurationService {
  // Homepage preview: one page of the shared pool.
  async fetchContent(page = 1, pageSize = 6): Promise<{ articles: NewsletterArticle[]; totalResults: number }> {
    const articles = await getArticlePool();
    const start = (page - 1) * pageSize;
    return { articles: articles.slice(start, start + pageSize), totalResults: articles.length };
  }

  // One issue for one reader, shaped by their length and extra-stories settings.
  async curateContent(
    userInterests: string[] = [],
    now = new Date(),
    opts: SectionOptions = { perSection: DEFAULT_PER_SECTION, extraStories: true }
  ): Promise<CuratedContent> {
    const sections = pickSections(await getArticlePool(), userInterests, now, opts);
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

const TOPIC_DESCRIPTIONS: Record<string, string> = {
  'ai-news': 'Major headlines and updates from the world of AI.',
  startups: 'Emerging companies, funding rounds, and startup news.',
  crypto: 'AI in crypto, blockchain, and Web3.',
  fintech: 'AI in finance, business, and the economy.',
  edtech: 'AI in education, learning, and upskilling.',
  autonomous: 'Self-driving, robotics, and automation.',
  healthtech: 'AI in healthcare, biotech, and life sciences.',
  policy: 'AI policy, regulation, and ethical debates.',
  research: 'Latest research, discoveries, and scientific advances.',
  opinion: 'Expert takes, analysis, and commentary.',
};
