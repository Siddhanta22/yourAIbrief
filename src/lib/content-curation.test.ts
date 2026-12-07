import { describe, expect, it } from 'vitest';
import { collectStories, pickSections, type FeedSource } from './content-curation';

const NOW = new Date('2026-12-06T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

const FEEDS: FeedSource[] = [
  { name: 'Alpha News', url: 'https://alpha.test/feed' },
  { name: 'Beta Blog', url: 'https://beta.test/feed' },
];

function rss(items: { title: string; link: string; date: Date; description?: string; image?: string; categories?: string[] }[]): string {
  return `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>t</title>${items
    .map(
      (i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${i.date.toUTCString()}</pubDate>` +
        `<description>${i.description ?? ''}</description>${i.image ? `<media:content url="${i.image}" medium="image"/>` : ''}` +
        `${(i.categories ?? []).map((c) => `<category><![CDATA[${c}]]></category>`).join('')}</item>`,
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

describe('collectStories', () => {
  it('merges feeds and Hacker News newest first, filling missing images from the article page and keeping stories without one', async () => {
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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => [a.title, a.source, a.image, a.summary])).toEqual([
      ['Model B launches', 'Alpha News', 'https://alpha.test/b.jpg', 'About B.'],
      ['No picture anywhere', 'Beta Blog', undefined, 'About C.'],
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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: [] });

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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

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

    const { stories: pool } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

    expect(pool.map((a) => a.url)).toEqual(['https://hn.test/ai', 'https://alpha.test/fresh']);
  });

  it('keeps only AI stories from a source that covers more than AI, judging by the page summary too', async () => {
    const fetch = fakeFetch({
      'https://wide.test/feed': rss([
        { title: 'Chips race heats up', link: 'https://wide.test/chips', date: hoursAgo(1), image: 'https://wide.test/1.jpg' },
        { title: 'OpenAI opens an office', link: 'https://wide.test/openai', date: hoursAgo(1), description: 'x', image: 'https://wide.test/2.jpg' },
        { title: 'Mahjong is back in the Bay Area', link: 'https://wide.test/mahjong', date: hoursAgo(1), description: 'A game.', image: 'https://wide.test/3.jpg' },
      ]),
      'https://wide.test/chips': page({ description: 'Nvidia sells more AI accelerators.' }),
    });

    const { stories } = await collectStories({ fetch, now: NOW, feeds: [{ name: 'Wide World', url: 'https://wide.test/feed', aiFilter: true }] });

    expect(stories.map((s) => s.url).sort()).toEqual(['https://wide.test/chips', 'https://wide.test/openai']);
  });

  it('turns down a story its feed already shows is off-topic without fetching its page', async () => {
    const fetched: string[] = [];
    const routes = {
      'https://wide.test/feed': rss([{ title: 'Mahjong is back in the Bay Area', link: 'https://wide.test/mahjong', date: hoursAgo(1), description: 'A game.' }]),
      'https://wide.test/mahjong': page({ image: 'https://wide.test/m.jpg' }),
    };
    const spy = (async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      return fakeFetch(routes)(input);
    }) as typeof fetch;

    const { stories } = await collectStories({ fetch: spy, now: NOW, feeds: [{ name: 'Wide World', url: 'https://wide.test/feed', aiFilter: true }] });

    expect(stories).toEqual([]);
    expect(fetched).not.toContain('https://wide.test/mahjong');
  });

  it('drops posts the feed itself marks as sponsored, from any source', async () => {
    const fetch = fakeFetch({
      'https://mag.test/feed': rss([
        { title: 'Building the next cognitive network', link: 'https://mag.test/ad', date: hoursAgo(1), description: 'AI for enterprise networks.', image: 'https://mag.test/1.jpg', categories: ['Artificial intelligence', 'sponsored'] },
        { title: 'Partner post about AI', link: 'https://mag.test/partner', date: hoursAgo(1), description: 'x', image: 'https://mag.test/2.jpg', categories: ['Sponsored Content'] },
        { title: 'OpenAI’s chief scientist on AI risk', link: 'https://mag.test/news', date: hoursAgo(1), description: 'x', image: 'https://mag.test/3.jpg', categories: ['Artificial intelligence'] },
      ]),
    });

    const { stories } = await collectStories({ fetch, now: NOW, feeds: [{ name: 'Mag', url: 'https://mag.test/feed' }] });

    expect(stories.map((s) => s.url)).toEqual(['https://mag.test/news']);
  });

  it('drops sponsored posts from Atom feeds too', async () => {
    const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>` +
      `<entry><title>Paid AI post</title><link href="https://atom.test/ad"/><updated>${hoursAgo(1).toISOString()}</updated><summary>AI things.</summary><category term="Sponsored Content"/></entry>` +
      `<entry><title>Real AI news</title><link href="https://atom.test/news"/><updated>${hoursAgo(1).toISOString()}</updated><summary>AI things.</summary><category term="AI"/></entry></feed>`;
    const fetch = fakeFetch({ 'https://atom.test/feed': atom, 'https://atom.test/news': page({ image: 'https://atom.test/1.jpg' }), 'https://atom.test/ad': page({}) });

    const { stories } = await collectStories({ fetch, now: NOW, feeds: [{ name: 'Atom', url: 'https://atom.test/feed' }] });

    expect(stories.map((s) => s.url)).toEqual(['https://atom.test/news']);
  });

  it('drops a source’s filler and paywalled posts by its own rules', async () => {
    const fetch = fakeFetch({
      'https://stat.test/feed': rss([
        { title: 'STAT+: Hospital AI use explodes', link: 'https://stat.test/paid', date: hoursAgo(1), description: 'x', image: 'https://stat.test/1.jpg' },
        { title: 'Video Friday: robots dance', link: 'https://stat.test/video', date: hoursAgo(1), description: 'x', image: 'https://stat.test/2.jpg' },
        { title: 'AI triages stroke patients in Alaska', link: 'https://stat.test/free', date: hoursAgo(1), description: 'x', image: 'https://stat.test/3.jpg' },
      ]),
    });
    const feed: FeedSource = { name: 'Stat', url: 'https://stat.test/feed', skip: [/^STAT\+:/, /^Video Friday/i] };

    const { stories } = await collectStories({ fetch, now: NOW, feeds: [feed] });

    expect(stories.map((s) => s.url)).toEqual(['https://stat.test/free']);
  });

  it('reads Hugging Face daily papers, keeping only well-upvoted recent ones', async () => {
    const paper = (id: string, title: string, upvotes: number, date: Date) => ({
      paper: { id, title, summary: `${title} abstract.`, upvotes, publishedAt: date.toISOString() },
      publishedAt: date.toISOString(),
      thumbnail: `https://hf.test/thumbs/${id}.png`,
    });
    const fetch = fakeFetch({
      'https://hf.test/api/daily_papers': JSON.stringify([
        paper('2612.00001', 'Faster attention', 45, hoursAgo(10)),
        paper('2612.00002', 'A minor tweak', 19, hoursAgo(10)),
        paper('2612.00004', 'Just enough votes', 20, hoursAgo(12)),
        paper('2611.00003', 'Old but popular', 90, hoursAgo(24 * 9)),
      ]),
    });
    const feed: FeedSource = { name: 'Hugging Face Papers', url: 'https://hf.test/api/daily_papers', kind: 'hf-papers' };

    const { stories } = await collectStories({ fetch, now: NOW, feeds: [feed] });

    expect(stories.map((s) => [s.title, s.url, s.source, s.image, s.summary])).toEqual([
      ['Faster attention', 'https://huggingface.co/papers/2612.00001', 'Hugging Face Papers', 'https://hf.test/thumbs/2612.00001.png', 'Faster attention abstract.'],
      ['Just enough votes', 'https://huggingface.co/papers/2612.00004', 'Hugging Face Papers', 'https://hf.test/thumbs/2612.00004.png', 'Just enough votes abstract.'],
    ]);
  });

  it('skips stories the library already has, without fetching their pages again', async () => {
    const fetched: string[] = [];
    const routes: Record<string, string> = {
      'https://alpha.test/feed': rss([
        { title: 'Known AI story', link: 'https://alpha.test/known', date: hoursAgo(2), description: 'x' },
        { title: 'New AI story', link: 'https://alpha.test/new', date: hoursAgo(1), description: 'x' },
      ]),
      'https://alpha.test/known': page({ image: 'https://alpha.test/k.jpg' }),
      'https://alpha.test/new': page({ image: 'https://alpha.test/n.jpg' }),
    };
    const spy = (async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      return fakeFetch(routes)(input);
    }) as typeof fetch;

    const { stories } = await collectStories({ fetch: spy, now: NOW, feeds: FEEDS, known: new Set(['alpha.test/known']) });

    expect(stories.map((s) => s.url)).toEqual(['https://alpha.test/new']);
    expect(fetched).not.toContain('https://alpha.test/known');
  });

  it('reports which sources worked and which failed', async () => {
    const fetch = fakeFetch({ 'https://alpha.test/feed': rss([]), 'https://beta.test/feed': new Error('socket hang up') });

    const { outcomes } = await collectStories({ fetch, now: NOW, feeds: FEEDS });

    expect(outcomes).toEqual([
      { source: 'Alpha News', ok: true },
      { source: 'Beta Blog', ok: false, error: 'socket hang up' },
      { source: 'Hacker News', ok: true },
    ]);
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
    const quick = pickSections(pool, ['research'], { since: hoursAgo(24), perSection: 3, extraStories: true });
    expect(quick.map((s) => [s.id, s.articles.length])).toEqual([['research', 3], ['whats-popping', 3]]);
    const deep = pickSections(pool, ['research'], { since: hoursAgo(24), perSection: 8, extraStories: true });
    expect(deep[0].articles).toHaveLength(8);
  });

  it('never sends a story Claude scored below 3, but sends one it hasn’t scored yet', () => {
    const scored = [
      { ...story(0, 'research'), score: 2 },
      { ...story(1, 'research'), score: 1 },
      { ...story(2, 'research'), score: 3 },
      { ...story(3, 'research'), score: null },
      { ...story(4, 'research') },
      { ...story(5, 'ai-news'), score: 2 },
    ];
    const sections = pickSections(scored, ['research'], { since: hoursAgo(24), perSection: 10, extraStories: true });
    expect(sections.flatMap((s) => s.articles.map((a) => a.id))).toEqual(['research-2', 'research-3', 'research-4']);
  });

  it('leaves out the extra stories section when the reader turned it off', () => {
    const sections = pickSections(pool, ['research'], { since: hoursAgo(24), perSection: 5, extraStories: false });
    expect(sections.map((s) => s.id)).toEqual(['research']);
  });

  it('puts stories from flagged outlets after the rest, without leaving them out', () => {
    const mixed = [
      { ...story(0, 'research'), source: 'Hype Daily' },
      { ...story(1, 'research'), source: 'Hype Daily' },
      story(2, 'research'),
      story(3, 'research'),
    ];
    const [research] = pickSections(mixed, ['research'], { since: hoursAgo(24), perSection: 3, extraStories: false, demoted: new Set(['Hype Daily']) });
    expect(research.articles.map((a) => a.id)).toEqual(['research-2', 'research-3', 'research-0']);
  });

  describe('the reader’s window', () => {
    const seen = (id: string, category: string, seenHoursAgo: number, publishedHoursAgo = seenHoursAgo) => ({
      ...story(0, category, publishedHoursAgo), id, url: `https://x.test/${id}`, firstSeenAt: hoursAgo(seenHoursAgo),
    });
    const ids = (sections: ReturnType<typeof pickSections>) => sections.flatMap((s) => s.articles.map((a) => a.id));

    it('gives a weekly reader stories from their whole week', () => {
      const week = [seen('monday', 'research', 24 * 6), seen('today', 'research', 2)];
      expect(ids(pickSections(week, ['research'], { since: hoursAgo(24 * 7), perSection: 5, extraStories: false }))).toEqual(['monday', 'today']);
    });

    it('leaves out what a daily reader already had yesterday, including the extra stories', () => {
      const stories = [seen('old', 'research', 30), seen('old-extra', 'ai-news', 30), seen('new', 'research', 2), seen('new-extra', 'ai-news', 3)];
      const sections = pickSections(stories, ['research'], { since: hoursAgo(24), perSection: 5, extraStories: true });
      expect(ids(sections)).toEqual(['new', 'new-extra']);
    });

    it('counts a story by when it was first seen, so a backdated post still reaches the reader', () => {
      const backdated = seen('backdated', 'research', 2, 30);
      expect(ids(pickSections([backdated], ['research'], { since: hoursAgo(24), perSection: 5, extraStories: false }))).toEqual(['backdated']);
    });

    it('leaves out an old post that was only just found', () => {
      const ancient = seen('ancient', 'research', 2, 24 * 5);
      expect(pickSections([ancient], ['research'], { since: hoursAgo(24), perSection: 5, extraStories: false })).toEqual([]);
    });

    it('leaves out a story first seen at the very moment of the last brief', () => {
      expect(pickSections([seen('edge', 'research', 24)], ['research'], { since: hoursAgo(24), perSection: 5, extraStories: false })).toEqual([]);
    });
  });
});
