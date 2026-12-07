import { describe, expect, it } from 'vitest';
import { buildArticlePool, pickSections, type FeedSource } from './content-curation';

const NOW = new Date('2026-12-06T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

const FEEDS: FeedSource[] = [
  { name: 'Alpha News', url: 'https://alpha.test/feed' },
  { name: 'Beta Blog', url: 'https://beta.test/feed' },
];

function rss(items: { title: string; link: string; date: Date; description?: string; image?: string }[]): string {
  return `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>t</title>${items
    .map(
      (i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${i.date.toUTCString()}</pubDate>` +
        `<description>${i.description ?? ''}</description>${i.image ? `<media:content url="${i.image}" medium="image"/>` : ''}</item>`,
    )
    .join('')}</channel></rss>`;
}

function page(meta: { image?: string; description?: string }): string {
  return `<html><head>${meta.image ? `<meta property="og:image" content="${meta.image}">` : ''}${
    meta.description ? `<meta property="og:description" content="${meta.description}">` : ''
  }</head><body></body></html>`;
}

function hn(hits: { title: string; url: string; points: number; date: Date }[]): string {
  return JSON.stringify({
    hits: hits.map((h) => ({ title: h.title, url: h.url, points: h.points, created_at: h.date.toISOString() })),
  });
}

// A fake network: exact URLs map to bodies, Hacker News is matched by host,
// anything else is a 404.
function fakeFetch(routes: Record<string, string | Error>, hackerNews = hn([])): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.startsWith('https://hn.algolia.com/') ? hackerNews : routes[url];
    if (body instanceof Error) throw body;
    if (body === undefined) return new Response('not found', { status: 404 });
    return new Response(body, { status: 200 });
  }) as typeof fetch;
}

describe('buildArticlePool', () => {
  it('merges feeds and Hacker News newest first, filling missing images from the article page', async () => {
    const fetch = fakeFetch(
      {
        'https://alpha.test/feed': rss([
          { title: 'Model A launches', link: 'https://alpha.test/a', date: hoursAgo(5), description: 'About A.', image: 'https://alpha.test/a.jpg' },
          { title: 'Model B launches', link: 'https://alpha.test/b', date: hoursAgo(1), description: 'About B.' },
        ]),
        'https://alpha.test/b': page({ image: 'https://alpha.test/b.jpg' }),
        'https://beta.test/feed': rss([{ title: 'No picture anywhere', link: 'https://beta.test/c', date: hoursAgo(2), description: 'About C.' }]),
        'https://beta.test/c': page({}),
        'https://hn.test/story': page({ image: 'https://hn.test/og.png', description: 'An AI lab explains its new chip.' }),
      },
      hn([{ title: 'New AI accelerator chip', url: 'https://hn.test/story', points: 400, date: hoursAgo(3) }]),
    );

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => [a.title, a.source, a.image, a.summary])).toEqual([
      ['Model B launches', 'Alpha News', 'https://alpha.test/b.jpg', 'About B.'],
      ['New AI accelerator chip', 'hn.test', 'https://hn.test/og.png', 'An AI lab explains its new chip.'],
      ['Model A launches', 'Alpha News', 'https://alpha.test/a.jpg', 'About A.'],
    ]);
  });

  it('keeps going when a source fails, and lists a story shared by two sources once', async () => {
    const fetch = fakeFetch(
      {
        'https://alpha.test/feed': new Error('socket hang up'),
        'https://beta.test/feed': rss([
          { title: 'Shared AI story', link: 'https://shared.test/story', date: hoursAgo(4), description: 'Shared.', image: 'https://shared.test/s.jpg' },
        ]),
        'https://shared.test/story': page({ image: 'https://shared.test/s.jpg', description: 'Shared.' }),
      },
      hn([{ title: 'Shared AI story', url: 'https://shared.test/story', points: 300, date: hoursAgo(4) }]),
    );

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => [a.url, a.source])).toEqual([['https://shared.test/story', 'Beta Blog']]);
  });

  it('keeps apostrophes in summaries taken from the article page and shortens long ones', async () => {
    const long = `${'word '.repeat(100)}end`;
    const fetch = fakeFetch(
      {
        'https://hn.test/apostrophe': `<meta property="og:image" content="https://hn.test/a.png"><meta property="og:description" content="OpenAI's new model can't count.">`,
        'https://hn.test/long': page({ image: 'https://hn.test/b.png', description: long }),
      },
      hn([
        { title: 'AI model one', url: 'https://hn.test/apostrophe', points: 500, date: hoursAgo(1) },
        { title: 'AI model two', url: 'https://hn.test/long', points: 500, date: hoursAgo(2) },
      ]),
    );

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: [] });

    expect(pool[0].summary).toBe("OpenAI's new model can't count.");
    expect(pool[1].summary.length).toBeLessThanOrEqual(301);
    expect(pool[1].summary.endsWith('…')).toBe(true);
  });

  it('drops deals and sponsored posts even from trusted feeds', async () => {
    const fetch = fakeFetch({
      'https://alpha.test/feed': rss([
        { title: 'AI earbuds are 30% off today', link: 'https://alpha.test/deal', date: hoursAgo(1), description: 'x', image: 'https://alpha.test/1.jpg' },
        { title: 'Sponsored: scaling AI with Acme Cloud', link: 'https://alpha.test/ad', date: hoursAgo(1), description: 'x', image: 'https://alpha.test/2.jpg' },
        { title: 'A real AI story', link: 'https://alpha.test/real', date: hoursAgo(1), description: 'x', image: 'https://alpha.test/3.jpg' },
      ]),
    });

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => a.url)).toEqual(['https://alpha.test/real']);
  });

  it('lists a story once when Hacker News links it with tracking parameters, under the outlet name', async () => {
    const fetch = fakeFetch(
      {
        'https://alpha.test/feed': rss([
          { title: 'AI story', link: 'https://alpha.test/2026/story/', date: hoursAgo(3), description: 'x', image: 'https://alpha.test/s.jpg' },
        ]),
        'https://www.alpha.test/2026/story?utm_source=hn#top': page({ image: 'https://alpha.test/s.jpg', description: 'x' }),
      },
      hn([{ title: 'AI story', url: 'https://www.alpha.test/2026/story?utm_source=hn#top', points: 300, date: hoursAgo(1) }]),
    );

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => [a.url, a.source])).toEqual([['https://alpha.test/2026/story/', 'Alpha News']]);
  });

  it('drops stories older than a week, and Hacker News stories that are low-voted or not about AI', async () => {
    const fetch = fakeFetch(
      {
        'https://alpha.test/feed': rss([
          { title: 'Fresh', link: 'https://alpha.test/fresh', date: hoursAgo(24 * 6), description: 'x', image: 'https://alpha.test/1.jpg' },
          { title: 'Stale', link: 'https://alpha.test/stale', date: hoursAgo(24 * 8), description: 'x', image: 'https://alpha.test/2.jpg' },
        ]),
        'https://hn.test/ai': page({ image: 'https://hn.test/1.png', description: 'x' }),
        'https://hn.test/low': page({ image: 'https://hn.test/2.png', description: 'x' }),
        'https://hn.test/rust': page({ image: 'https://hn.test/3.png', description: 'x' }),
      },
      hn([
        { title: 'OpenAI ships a model', url: 'https://hn.test/ai', points: 500, date: hoursAgo(2) },
        { title: 'Tiny AI side project', url: 'https://hn.test/low', points: 40, date: hoursAgo(2) },
        { title: 'Rust 2.0 released', url: 'https://hn.test/rust', points: 900, date: hoursAgo(2) },
      ]),
    );

    const pool = await buildArticlePool({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => a.url)).toEqual(['https://hn.test/ai', 'https://alpha.test/fresh']);
  });
});

describe('pickSections', () => {
  const story = (n: number, category: string, ageHours = 3) => ({
    id: `${category}-${n}`, title: `${category} story ${n}`, summary: '', url: `https://x.test/${category}/${n}`,
    source: 'x.test', publishedAt: hoursAgo(ageHours), tags: [], relevance: 1, category,
  });
  const pool = [
    ...Array.from({ length: 10 }, (_, i) => story(i, 'research')),
    ...Array.from({ length: 10 }, (_, i) => story(i, 'ai-news')),
  ];

  it('gives each topic as many stories as the reader’s length allows', () => {
    const quick = pickSections(pool, ['research'], NOW, { perSection: 3, extraStories: true });
    expect(quick.map((s) => [s.id, s.articles.length])).toEqual([['research', 3], ['whats-popping', 3]]);
    const deep = pickSections(pool, ['research'], NOW, { perSection: 8, extraStories: true });
    expect(deep[0].articles).toHaveLength(8);
  });

  it('leaves out the extra stories section when the reader turned it off', () => {
    const sections = pickSections(pool, ['research'], NOW, { perSection: 5, extraStories: false });
    expect(sections.map((s) => s.id)).toEqual(['research']);
  });

  it('puts stories from flagged outlets after the rest, without leaving them out', () => {
    const mixed = [
      { ...story(0, 'research'), source: 'Hype Daily' },
      { ...story(1, 'research'), source: 'Hype Daily' },
      story(2, 'research'),
      story(3, 'research'),
    ];
    const [research] = pickSections(mixed, ['research'], NOW, { perSection: 3, extraStories: false, demoted: new Set(['Hype Daily']) });
    expect(research.articles.map((a) => a.id)).toEqual(['research-2', 'research-3', 'research-0']);
  });
});
