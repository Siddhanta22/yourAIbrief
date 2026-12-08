import { NewsletterArticle, NewsletterSection } from '@/types';
import { categorizeArticle, isAboutAI } from './categorize';
import { parseFeed, toPlainText, truncate, SUMMARY_MAX, type FeedItem } from './feeds';
import { TOPICS } from './topics';
import { sortByKeywords } from './storySort';
import type { SectionId, StoryTopicId } from './taxonomy';

export interface FeedSource {
  name: string;
  url: string;
  kind?: 'rss' | 'hf-papers'; // RSS or Atom unless said otherwise
  aiFilter?: boolean; // the source covers more than AI: keep only stories about it
  skip?: RegExp[]; // the source's own filler, ads and paywalled posts, matched against the title
}

// Chosen for quality after reading each one's recent posts (December 2026).
// AI sections and AI-only writers need no filter; wider outlets get aiFilter.
export const FEEDS: FeedSource[] = [
  // News outlets' AI sections
  { name: 'TechCrunch', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { name: 'The Verge', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { name: 'Ars Technica', url: 'https://arstechnica.com/ai/feed/' },
  { name: 'MIT Technology Review', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed' },
  { name: 'Wired', url: 'https://www.wired.com/feed/tag/ai/latest/rss' },
  { name: 'The Decoder', url: 'https://the-decoder.com/feed/' },
  { name: 'The Register', url: 'https://www.theregister.com/software/ai_ml/headlines.atom' },
  { name: 'IEEE Spectrum', url: 'https://spectrum.ieee.org/feeds/topic/artificial-intelligence.rss', skip: [/^Video Friday/i] },
  { name: 'IEEE Spectrum Robotics', url: 'https://spectrum.ieee.org/feeds/topic/robotics.rss', skip: [/^Video Friday/i] },
  { name: 'The Conversation', url: 'https://theconversation.com/global/topics/artificial-intelligence-ai-90/articles.atom' },
  { name: 'STAT', url: 'https://www.statnews.com/tag/artificial-intelligence/feed/', skip: [/^STAT\+/i] },
  { name: 'MIT News', url: 'https://news.mit.edu/topic/mitartificial-intelligence2-rss.xml' },
  // Wider outlets: only their AI stories
  { name: 'Rest of World', url: 'https://restofworld.org/feed/latest', aiFilter: true },
  { name: 'South China Morning Post', url: 'https://www.scmp.com/rss/36/feed', aiFilter: true },
  { name: '404 Media', url: 'https://www.404media.co/rss/', aiFilter: true, skip: [/^Podcast:/i, /^Behind the Blog/i] },
  { name: 'The Record', url: 'https://therecord.media/feed', aiFilter: true },
  { name: 'Pew Research Center', url: 'https://www.pewresearch.org/internet/feed/', aiFilter: true, skip: [/^(Methodology|Acknowledgments)$/i] },
  { name: 'Quanta Magazine', url: 'https://www.quantamagazine.org/computer-science/feed/', aiFilter: true },
  // Writers and researchers
  { name: 'Understanding AI', url: 'https://www.understandingai.org/feed' },
  { name: 'One Useful Thing', url: 'https://www.oneusefulthing.org/feed' },
  { name: 'AI as Normal Technology', url: 'https://www.normaltech.ai/feed' },
  { name: 'Import AI', url: 'https://importai.substack.com/feed' },
  { name: 'Interconnects', url: 'https://www.interconnects.ai/feed' },
  { name: 'Latent Space', url: 'https://www.latent.space/feed' },
  // Release notes and sponsor updates are not news.
  { name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', aiFilter: true, skip: [/^[\w-]+ \d+(\.\d+)+\w*$/, /sponsors-only/i] },
  // Labs
  { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
  { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
  { name: 'Google AI', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Google Research', url: 'https://research.google/blog/rss/', aiFilter: true },
  { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
  { name: 'Hugging Face Papers', url: 'https://huggingface.co/api/daily_papers?limit=100', kind: 'hf-papers' },
];

// A paper needs this many upvotes on Hugging Face's daily list: the votes are the quality filter.
const HF_MIN_UPVOTES = 20;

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
  if (feed.kind === 'hf-papers') return fromHuggingFacePapers(fetchFn, feed, now);
  const items = await parseFeed(await getText(fetchFn, feed.url, MAX_FEED_BYTES));
  return items
    .filter((i) => now.getTime() - i.publishedAt.getTime() < MAX_AGE_MS)
    .filter((i) => !feed.skip?.some((rx) => rx.test(i.title)))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, MAX_PER_FEED)
    .map((i) => ({ ...i, source: feed.name }));
}

// Hugging Face's daily list of papers, as JSON. Each links to its page there.
async function fromHuggingFacePapers(fetchFn: typeof fetch, feed: FeedSource, now: Date): Promise<Candidate[]> {
  type Entry = { paper?: { id?: unknown; title?: unknown; summary?: unknown; upvotes?: unknown; publishedAt?: unknown }; publishedAt?: unknown; thumbnail?: unknown };
  const entries = JSON.parse(await getText(fetchFn, feed.url, MAX_FEED_BYTES)) as unknown;
  if (!Array.isArray(entries)) throw new Error('not a list of papers');
  const stories: Candidate[] = [];
  for (const e of entries as Entry[]) {
    const p = e.paper;
    if (!p || typeof p.id !== 'string' || typeof p.title !== 'string' || !/^[\w.-]+$/.test(p.id)) continue;
    if (typeof p.upvotes !== 'number' || p.upvotes < HF_MIN_UPVOTES) continue;
    const publishedAt = new Date(String(e.publishedAt ?? p.publishedAt ?? ''));
    if (Number.isNaN(publishedAt.getTime()) || now.getTime() - publishedAt.getTime() >= MAX_AGE_MS) continue;
    stories.push({
      title: toPlainText(p.title),
      url: `https://huggingface.co/papers/${p.id}`,
      summary: truncate(toPlainText(typeof p.summary === 'string' ? p.summary : ''), SUMMARY_MAX),
      publishedAt,
      image: typeof e.thumbnail === 'string' && e.thumbnail.startsWith('https://') ? e.thumbnail : undefined,
      source: feed.name,
    });
  }
  return stories.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()).slice(0, MAX_PER_FEED);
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
// A page the time budget cut off is marked, so the story waits for the next run.
async function withPageMeta<C extends Candidate>(fetchFn: typeof fetch, c: C, deadline: AbortSignal): Promise<C & { cutOff?: boolean }> {
  if (c.image && c.summary) return c;
  if (deadline.aborted) return { ...c, cutOff: true };
  let html: string;
  try {
    html = await getText(fetchFn, c.url, MAX_PAGE_BYTES, deadline);
  } catch {
    return deadline.aborted ? { ...c, cutOff: true } : c;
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

// A story as the library stores it. key is the URL normalised (see dedupeKey),
// so the same article linked two ways is stored once.
export interface NewStory {
  key: string;
  url: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: Date;
  image?: string;
  category: string;
  topic: StoryTopicId; // keyword sorting, until Claude's note replaces it
  section: SectionId;
}

export interface SourceOutcome {
  source: string;
  ok: boolean;
  error?: string;
}

// The new stories from the last week across every source, newest first, and
// how each source fared. Stories the library already has (known keys) are
// skipped before any page is fetched. A source that fails is skipped, not fatal.
export async function collectStories({
  fetch: fetchFn = fetch,
  now = new Date(),
  feeds = FEEDS,
  known = new Set<string>(),
}: { fetch?: typeof fetch; now?: Date; feeds?: FeedSource[]; known?: ReadonlySet<string> } = {}): Promise<{ stories: NewStory[]; outcomes: SourceOutcome[] }> {
  const sources = [
    ...feeds.map((f) => ({ name: f.name, aiFilter: !!f.aiFilter, load: () => fromFeed(fetchFn, f, now) })),
    { name: 'Hacker News', aiFilter: false, load: () => fromHackerNews(fetchFn, now, feeds) },
  ];
  const settled = await Promise.allSettled(sources.map((s) => s.load()));

  const seen = new Set<string>(known);
  const candidates: (Candidate & { aiFilter: boolean })[] = [];
  const outcomes: SourceOutcome[] = settled.map((result, i) => {
    if (result.status === 'rejected') {
      const error = String(result.reason?.message ?? result.reason);
      console.error(`[Feeds] ${sources[i].name} failed:`, error);
      return { source: sources[i].name, ok: false, error };
    }
    for (const c of result.value) {
      const key = dedupeKey(c.url);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ ...c, aiFilter: sources[i].aiFilter });
    }
    return { source: sources[i].name, ok: true };
  });

  // Rejected stories are never stored, so they come back every hour: turn down
  // the ones the feed already shows are off-topic before spending page fetches.
  const wanted = (c: Candidate & { aiFilter: boolean }) => !isPromo(c) && (!c.aiFilter || isAboutAI({ title: c.title, description: c.summary }));
  const deadline = AbortSignal.timeout(PAGE_PHASE_BUDGET_MS);
  const worthFetching = candidates.filter((c) => !c.summary || wanted(c));
  const filled = await mapLimit(worthFetching, PAGE_FETCH_CONCURRENCY, (c) => withPageMeta(fetchFn, c, deadline));
  const stories = filled
    .filter((c) => !c.cutOff && wanted(c))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .map((c) => ({
      key: dedupeKey(c.url),
      url: c.url,
      title: c.title,
      summary: c.summary,
      source: c.source,
      publishedAt: c.publishedAt,
      image: c.image,
      category: categorizeArticle({ title: c.title, description: c.summary }),
      ...sortByKeywords({ title: c.title, description: c.summary }),
    }));
  return { stories, outcomes };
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
export const DEFAULT_PER_SECTION = 5;

export interface SectionOptions {
  since: Date; // the reader's last brief (see issueWindow): only stories first seen after it
  perSection: number;
  extraStories: boolean; // add a closing section of the best stories outside the reader's topics
  demoted?: Set<string>; // outlets readers flagged as low quality: their stories go last
}

// A post first seen after the last brief but published this long before it is
// a backdated one (still news); anything older is an old post just found.
const BACKDATE_GRACE_MS = 2 * DAY_MS;

// Claude's score below which a story is junk: a rewritten press release, an ad,
// an SEO explainer. A story not scored yet still goes out.
export const MIN_SCORE = 3;

export function inWindow(a: NewsletterArticle, since: Date): boolean {
  const seen = new Date(a.firstSeenAt ?? a.publishedAt).getTime();
  return seen > since.getTime() && new Date(a.publishedAt).getTime() >= since.getTime() - BACKDATE_GRACE_MS;
}

// A section per chosen topic, then, if wanted, a section of the best
// remaining AI stories, all from the reader's window.
export function pickSections(pool: NewsletterArticle[], userInterests: string[], opts: SectionOptions): NewsletterSection[] {
  const used = new Set<string>();
  const sections: NewsletterSection[] = [];
  pool = pool.filter((a) => inWindow(a, opts.since) && (a.score ?? MIN_SCORE) >= MIN_SCORE);
  if (opts.demoted?.size) {
    const demoted = opts.demoted;
    pool = [...pool.filter((a) => !demoted.has(a.source)), ...pool.filter((a) => demoted.has(a.source))];
  }

  for (const topic of userInterests) {
    if (!TOPIC_LABELS[topic]) continue;
    const picked = pool.filter((a) => a.category === topic && !used.has(a.url)).slice(0, opts.perSection);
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
    const more = pool.filter((a) => !used.has(a.url)).slice(0, opts.perSection);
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
