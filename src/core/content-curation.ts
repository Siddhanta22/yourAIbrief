import { NewsletterArticle, NewsletterSection } from '@/types';
import { isAboutAI } from './aboutAI';
import { parseFeed, toPlainText, truncate, SUMMARY_MAX, type FeedItem } from './feeds';
import { sortByKeywords } from './storySort';
import { BIG_ONE, BUBBLE, LIGHTNING, STORY_SECTIONS, TRY_THIS, topicLabel, type SectionId, type StoryTopicId } from './taxonomy';
import type { Length, Level } from './readerPrefs';
import { FULL_STORIES, MAX_OTHER_SIDES, ONE_LINERS } from './briefLength';
import { builderLean } from './builderLean';
import type { Tool } from './extras';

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

export interface IssueOptions {
  since: Date; // the reader's last brief (see issueWindow): only stories first seen after it
  now: Date;
  frequency: 'daily' | 'weekly' | 'monthly';
  length: Length;
  level: Level;
  sections: readonly string[]; // the sections the reader has on (see shownSections)
  topicWeights?: Partial<Record<string, number>>; // the reader's taste (see topicTaste), added to each story's score
  bubble?: readonly string[]; // topics the reader set to Less, when this issue has Outside Your Bubble
  demoted?: Set<string>; // outlets readers flagged as low quality: their stories go last
  tryThis?: Tool | null; // the day's pick for the reader's level (see extras)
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

// The Big One comes from the same stretch for every reader of a frequency,
// not from each reader's own window, so it is the story everyone shares.
const BIG_ONE_PERIOD_MS: Record<IssueOptions['frequency'], number> = { daily: DAY_MS, weekly: 7 * DAY_MS, monthly: 30 * DAY_MS };

const BIG_ONE_TITLE: Record<IssueOptions['frequency'], string> = {
  daily: 'The Big One',
  weekly: 'Story of the Week',
  monthly: 'Story of the Month',
};

const PER_SECTION_CAP = 4;
// Outside Your Bubble needs a story Claude scored this high: it has to be worth the detour.
const BUBBLE_MIN_SCORE = 4;
// A story filed in a section the reader has off reaches them only if it is this big.
const BIG_STORY_SCORE = 5;
// Engineering stories are for builders: they never lead a curious reader's issue.
const BUILDERS_ONLY = 'hood';
// The visual sections: a story there needs a picture.
const NEEDS_IMAGE = new Set<string>([BIG_ONE, 'drops']);

const coverage = (a: NewsletterArticle) => 1 + (a.alsoCoveredBy?.length ?? 0);
const scoreOf = (a: NewsletterArticle) => a.score ?? MIN_SCORE;
const newer = (a: NewsletterArticle, b: NewsletterArticle) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();

// The builder lean (see builderLean.ts) in a builder's brief. In the ranking
// each step is a tenth of a score point, at most 0.4: less than one More or
// Less, so a topic a builder set by hand always wins over it. For The Big One
// each step is 15% of score times coverage, as on the edition.
const RANK_LEAN_STEP = 0.1;
const BIG_ONE_LEAN_STEP = 0.15;

// Best first for this reader: flagged outlets last, then Claude's score plus
// the reader's weight for the topic (and the builder lean), then coverage,
// then the newest.
function rankFor(stories: NewsletterArticle[], opts: Pick<IssueOptions, 'topicWeights' | 'demoted' | 'level'>): NewsletterArticle[] {
  const flagged = (a: NewsletterArticle) => (opts.demoted?.has(a.source) ? 1 : 0);
  const lean = (a: NewsletterArticle) => (opts.level === 'builder' ? RANK_LEAN_STEP * builderLean(a) : 0);
  const rank = (a: NewsletterArticle) => scoreOf(a) + (opts.topicWeights?.[a.topic ?? ''] ?? 0) + lean(a);
  return [...stories].sort((a, b) => flagged(a) - flagged(b) || rank(b) - rank(a) || coverage(b) - coverage(a) || newer(a, b));
}

// The most significant story, whatever the reader's taste: flagged outlets
// last, then score times coverage (leaned for builders), then the newest.
function mostSignificant(stories: NewsletterArticle[], demoted?: Set<string>, level?: Level): NewsletterArticle | undefined {
  const flagged = (a: NewsletterArticle) => (demoted?.has(a.source) ? 1 : 0);
  const lean = (a: NewsletterArticle) => (level === 'builder' ? 1 + BIG_ONE_LEAN_STEP * builderLean(a) : 1);
  const weight = (a: NewsletterArticle) => scoreOf(a) * coverage(a) * lean(a);
  return [...stories].sort((a, b) => flagged(a) - flagged(b) || weight(b) - weight(a) || newer(a, b))[0];
}

// One issue in the fixed skeleton, from the stories in the reader's window.
export function planIssue(library: NewsletterArticle[], opts: IssueOptions): NewsletterSection[] {
  const pool = library.filter((a) => inWindow(a, opts.since) && scoreOf(a) >= MIN_SCORE);
  const shown = new Set(opts.sections);
  const sections: NewsletterSection[] = [];
  const add = (id: string, title: string, description: string, articles: NewsletterArticle[]) => {
    if (articles.length) sections.push({ id, title, description, articles, category: id, order: sections.length });
  };

  // The Big One: the most significant, most covered story with a picture from
  // the shared period, the same for every reader at a level (builders' with
  // the builder lean). Topic settings don't touch it. A reader who already had the top story (it is outside
  // their window) gets the runner-up instead.
  const periodStart = opts.now.getTime() - BIG_ONE_PERIOD_MS[opts.frequency];
  const bigOne = mostSignificant(
    pool.filter(
      (a) => a.image && new Date(a.firstSeenAt ?? a.publishedAt).getTime() > periodStart && (opts.level === 'builder' || a.section !== BUILDERS_ONLY)
    ),
    opts.demoted,
    opts.level
  );
  if (bigOne) add(BIG_ONE, BIG_ONE_TITLE[opts.frequency], 'The story everyone will be talking about.', [bigOne]);

  // The rest by score plus the reader's weight for the story's topic.
  const ranked = rankFor(pool.filter((a) => a !== bigOne), opts);
  const fullSections = STORY_SECTIONS.filter((s) => shown.has(s.id));
  const full = new Map<string, NewsletterArticle[]>(fullSections.map((s) => [s.id, []]));
  let slots = FULL_STORIES[opts.length];
  for (const a of ranked) {
    if (slots === 0) break;
    const filed = full.get(a.section ?? '');
    if (!filed || filed.length >= PER_SECTION_CAP || (NEEDS_IMAGE.has(a.section!) && !a.image)) continue;
    filed.push(a);
    slots--;
  }
  for (const s of fullSections) add(s.id, s.label, s.description, full.get(s.id)!);

  // Outside Your Bubble: the strongest story left from a topic the reader
  // turned down, picked before the one-liners so it isn't spent on one.
  // Neither spends a slot on a story from a section the reader has off, unless it is big.
  const inPlace = new Set(sections.flatMap((s) => s.articles));
  const left = ranked.filter((a) => !inPlace.has(a) && (shown.has(a.section ?? '') || scoreOf(a) >= BIG_STORY_SCORE));
  const bubble = mostSignificant(
    left.filter((a) => (opts.bubble ?? []).includes(a.topic ?? '') && scoreOf(a) >= BUBBLE_MIN_SCORE),
    opts.demoted
  );

  if (shown.has(LIGHTNING)) {
    add(LIGHTNING, 'Lightning Round', 'Everything else worth knowing, one line each.', left.filter((a) => a !== bubble).slice(0, ONE_LINERS[opts.length]));
  }
  if (bubble) add(BUBBLE, 'Outside Your Bubble', `You set ${topicLabel(bubble.topic!)} to Less, but this one is worth a look.`, [bubble]);

  // The tool's story may be from earlier in the week, so it is looked up in
  // the whole library; it gives the tool its source, and its votes a topic.
  // A story already in the issue covers the tool, and one link can't carry two votes.
  const inIssue = new Set(sections.flatMap((s) => s.articles.map((a) => a.url)));
  if (shown.has(TRY_THIS) && opts.tryThis && !inIssue.has(opts.tryThis.url)) {
    const { name, what, url } = opts.tryThis;
    const from = library.find((a) => a.url === url);
    const source = from?.source ?? new URL(url).hostname.replace(/^www\./, '');
    add(TRY_THIS, 'Try This', 'One thing to try today.', [
      { id: url, title: name, summary: what, url, source, publishedAt: from?.publishedAt ?? new Date(), tags: [], relevance: 1, topic: from?.topic },
    ]);
  }

  // "The other side" is for the first few opinion pieces a reader meets; any
  // more and the issue reads like a debate. One-liners never carry it.
  let sides = 0;
  for (const s of sections) {
    s.articles = s.articles.map((a) => {
      if (!a.otherSide) return a;
      if (s.id !== LIGHTNING && sides < MAX_OTHER_SIDES) {
        sides++;
        return a;
      }
      return { ...a, otherSide: null };
    });
  }
  return sections;
}
