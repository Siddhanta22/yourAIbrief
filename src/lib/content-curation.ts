import { NewsletterArticle, NewsletterSection } from '@/types';
import axios from 'axios';
import { categorizeArticle } from './categorize';
import { TOPICS } from './topics';

const NEWS_API_URL = 'https://newsapi.org/v2/everything';
const AI_QUERY = '"artificial intelligence" OR AI OR "machine learning" OR "deep learning" OR "neural network" OR "generative ai" OR LLM';

// Whitelist of reputable sources (finalized)
const SOURCE_WHITELIST = [
  // Tech & AI News
  'TechCrunch', 'VentureBeat', 'The Verge', 'Wired', 'Ars Technica', 'ZDNet', 'Engadget', 'The Register', 'TechRepublic', 'The Information', 'MarkTechPost', 'Analytics India Magazine', 'Towards Data Science', 'AI Weirdness', 'CurrentAI.news',
  // Business & Finance
  'Bloomberg', 'Wall Street Journal', 'WSJ', 'Financial Times', 'FT', 'CNBC', 'Reuters', 'Forbes', 'Business Insider', 'Yahoo Finance', 'Quartz',
  // Science & Academic
  'MIT Technology Review', 'Nature', 'Science', 'Scientific American', 'arXiv', 'Tech Xplore', 'Phys.org',
  // Industry & Policy
  'Fast Company', 'Harvard Business Review', 'McKinsey Insights', 'Gartner', 'CB Insights',
  // Mainstream/High-Frequency
  'Futurism', 'The Guardian', 'BBC', 'New York Times', 'LA Times', 'Associated Press', 'Axios',
  // Global/Emerging Market
  'Rest of World', 'Analytics Vidhya', 'SyncedReview',
  // Previously added sources
  'SiliconANGLE News', 'Biztoc.com', 'Raw Story', 'The Conversation Africa', 'The Drum', 'NBC News', 'Digital Journal', 'The Times of India', 'Malwarebytes.com',
];

// Blocklist of sources to exclude (add to this as you find spam/ads)
const SOURCE_BLOCKLIST: string[] = [
  'Just Jared',
  'Onefootball',
  'Bleeding Cool',
  'Biztoc',
  'PBS',
  'PAUL TAN\'S AUTOMOTIVE NEWS',
  'CarScoops',
  'Motor1',
  'AutoBlog',
  'Car and Driver',
  'Motor Trend',
  'Automotive News',
  // Finance/press-release wires and low-signal feeds
  'GlobeNewswire',
  'PR Newswire',
  'Business Wire',
  'ETF Daily News',
  'American Banking News',
  'PYMNTS',
  'Poynter',
  // Deal aggregators and non-editorial noise
  'Dealnews.com',
  'PyPI',
  'Pypi.org',
  'Lawyersgunsmoneyblog.com',
  // Example: 'Some Spam Source', 'Clickbait News',
];

// Hard keyword blocklist – drop if these look finance/ticker-centric or PR-only
const KEYWORD_BLOCKLIST: RegExp[] = [
  /\betf[s]?\b/i,
  /\bdividend[s]?\b/i,
  /\bdistribution[s]?\b/i,
  /\bearnings\b/i,
  /\beps\b/i,
  /\bprice target\b/i,
  /\boptions volume\b/i,
  /\bNYSE\b/i,
  /\bNASDAQ\b/i,
  /\bDow Jones\b/i,
  /\bpress release\b/i,
  /\bquarterly results\b/i,
  // Deal listicles / promotional content (e.g. "(PR) ...", "up to 93% off", "Reg. $97")
  /^\(PR\)/i,
  /\bsponsored\b/i,
  /\bpromo code\b/i,
  /\bdiscount code\b/i,
  /\breg\.?\s*\$\d/i,
  /\d+%\s*off\b/i,
  /\$\d+\s*off\b/i,
  /\bfree shipping\b/i,
  /\bbuy now\b/i,
];

function isSourceWhitelisted(sourceName: string): boolean {
  if (!sourceName) return false;
  return SOURCE_WHITELIST.some((w) => sourceName.toLowerCase().includes(w.toLowerCase()));
}

function isAIArticle(article: { title?: string; description?: string | null }): boolean {
  const text = `${article.title} ${article.description || ''}`.toLowerCase();
  return /\b(ai|artificial intelligence|machine learning|deep learning|llm|generative ai|neural network|openai|chatgpt|deepmind|anthropic|gpt)\b/.test(text);
}

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

type PoolArticle = NewsletterArticle & { categoryLabel: string };

function toPoolArticle(raw: any): PoolArticle | null {
  if (typeof raw?.urlToImage !== 'string' || !raw.urlToImage.trim()) return null;
  const source: string = raw.source?.name || '';
  const text = `${raw.title} ${raw.description || ''}`;
  if (SOURCE_BLOCKLIST.some((b) => source.toLowerCase().includes(b.toLowerCase()))) return null;
  if (KEYWORD_BLOCKLIST.some((rx) => rx.test(text))) return null;
  if (!isAIArticle(raw)) return null;

  const category = categorizeArticle({ title: raw.title, description: raw.description });
  return {
    id: raw.url,
    title: raw.title,
    summary: raw.description || raw.content || '',
    url: raw.url,
    source,
    publishedAt: raw.publishedAt ? new Date(raw.publishedAt) : new Date(),
    tags: [],
    relevance: 1,
    category,
    categoryLabel: TOPIC_LABELS[category],
    image: raw.urlToImage,
  };
}

// Whitelisted outlets first, then newest first.
function byQuality(a: PoolArticle, b: PoolArticle): number {
  const w = Number(isSourceWhitelisted(b.source)) - Number(isSourceWhitelisted(a.source));
  return w || new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
}

// NewsAPI's free plan allows 100 requests a day, so the filtered pool is fetched
// at most once per TTL per warm instance and shared by the preview and every send.
const POOL_TTL_MS = 15 * 60 * 1000;
const RAW_PAGE_SIZE = 100;
const MAX_RAW_PAGES = 5;
let pool: { articles: PoolArticle[]; fetchedAt: number } | null = null;

async function getArticlePool(): Promise<PoolArticle[]> {
  if (pool && Date.now() - pool.fetchedAt < POOL_TTL_MS) return pool.articles;

  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) {
    console.error('[NewsAPI] NEWS_API_KEY is missing');
    return [];
  }

  const seen = new Set<string>();
  const articles: PoolArticle[] = [];
  for (let page = 1; page <= MAX_RAW_PAGES; page++) {
    let raw: any[];
    try {
      const res = await axios.get(NEWS_API_URL, {
        params: { apiKey, language: 'en', pageSize: RAW_PAGE_SIZE, page, sortBy: 'publishedAt', q: AI_QUERY },
      });
      raw = res.data?.articles ?? [];
    } catch (e: any) {
      // Keep whatever earlier pages returned rather than failing the whole fetch.
      console.error(`[NewsAPI] page ${page} failed:`, e?.response?.status || e?.message);
      break;
    }
    if (raw.length === 0) break;
    for (const r of raw) {
      const a = toPoolArticle(r);
      if (a && !seen.has(a.url)) {
        seen.add(a.url);
        articles.push(a);
      }
    }
  }

  articles.sort(byQuality);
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
const PER_SECTION = 5;

export class ContentCurationService {
  // Homepage preview: one page of the shared pool.
  async fetchContent(page = 1, pageSize = 6): Promise<{ articles: NewsletterArticle[]; totalResults: number }> {
    const articles = await getArticlePool();
    const start = (page - 1) * pageSize;
    return { articles: articles.slice(start, start + pageSize), totalResults: articles.length };
  }

  // One issue: a section per chosen topic (stories from the last 2 days), then
  // a section of the best remaining AI stories from the last week.
  async curateContent(userInterests: string[] = [], now = new Date()): Promise<CuratedContent> {
    const all = await getArticlePool();
    const used = new Set<string>();
    const sections: NewsletterSection[] = [];

    for (const topic of userInterests) {
      if (!TOPIC_LABELS[topic]) continue;
      const picked = all
        .filter((a) => a.category === topic && !used.has(a.url) && now.getTime() - new Date(a.publishedAt).getTime() < 2 * DAY_MS)
        .slice(0, PER_SECTION);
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

    const more = all
      .filter((a) => !used.has(a.url) && now.getTime() - new Date(a.publishedAt).getTime() < 7 * DAY_MS)
      .slice(0, PER_SECTION);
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
