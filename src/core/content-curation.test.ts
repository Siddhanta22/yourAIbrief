import { describe, expect, it } from 'vitest';
import { collectStories, planIssue, type FeedSource } from './content-curation';
import type { NewsletterArticle, NewsletterSection } from '@/types';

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

describe('planIssue', () => {
  type Over = Partial<NewsletterArticle>;
  const story = (id: string, over: Over = {}): NewsletterArticle => ({
    id, title: `Story ${id}`, summary: '', url: `https://x.test/${id}`, source: 'x.test', publishedAt: hoursAgo(3),
    tags: [], relevance: 1, section: 'money', topic: 'business', score: 3, image: 'https://img.test/1.jpg', ...over,
  });
  const CURIOUS = ['drops', 'money', 'rulebook', 'lab', 'lightning', 'try'];
  const BUILDER = ['drops', 'money', 'rulebook', 'lab', 'hood', 'lightning', 'try'];
  const without = (id: string) => CURIOUS.filter((s) => s !== id);
  const base = { since: hoursAgo(24), now: NOW, length: 'standard' as const, level: 'curious' as const, sections: CURIOUS, frequency: 'daily' as const };
  const ids = (sections: NewsletterSection[], id?: string) =>
    sections.filter((s) => !id || s.id === id).flatMap((s) => s.articles.map((a) => a.id));
  const covered = (n: number) => Array.from({ length: n }, (_, i) => ({ source: `Outlet ${i}`, url: `https://o.test/${i}` }));

  it('leads with the story whose score times coverage is highest, and names it for the reader’s period', () => {
    const pool = [
      story('good-alone', { score: 5 }), // 5 x 1
      story('widely-covered', { score: 4, alsoCoveredBy: covered(2) }), // 4 x 3
      story('no-picture', { score: 5, alsoCoveredBy: covered(5), image: undefined }),
    ];
    const daily = planIssue(pool, base);
    expect(daily[0]).toMatchObject({ id: 'big-one', title: 'The Big One' });
    expect(ids(daily, 'big-one')).toEqual(['widely-covered']);
    expect(planIssue(pool, { ...base, frequency: 'weekly' })[0].title).toBe('Story of the Week');
    expect(planIssue(pool, { ...base, frequency: 'monthly' })[0].title).toBe('Story of the Month');
  });

  it('picks The Big One from the shared day, week or month, so readers with different windows get the same one', () => {
    const pool = [
      story('last-week-giant', { score: 5, alsoCoveredBy: covered(6), firstSeenAt: hoursAgo(24 * 4), publishedAt: hoursAgo(24 * 4) }),
      story('todays-biggest', { score: 4, alsoCoveredBy: covered(1), firstSeenAt: hoursAgo(5) }),
    ];
    const backFromPause = planIssue(pool, { ...base, since: hoursAgo(24 * 7) });
    const usual = planIssue(pool, base);
    expect(ids(backFromPause, 'big-one')).toEqual(['todays-biggest']);
    expect(ids(usual, 'big-one')).toEqual(['todays-biggest']);
    expect(ids(backFromPause, 'money')).toContain('last-week-giant'); // still in their issue, just not the lead
    expect(ids(planIssue(pool, { ...base, frequency: 'weekly', since: hoursAgo(24 * 7) }), 'big-one')).toEqual(['last-week-giant']);
  });

  it('never leads with a story the reader already had: the runner-up leads instead', () => {
    const pool = [story('sent-this-morning', { score: 5, alsoCoveredBy: covered(3), firstSeenAt: hoursAgo(10) }), story('runner-up', { score: 4, firstSeenAt: hoursAgo(2) })];
    expect(ids(planIssue(pool, { ...base, since: hoursAgo(6) }), 'big-one')).toEqual(['runner-up']);
  });

  it('shares the length’s full-story slots across the sections by score, at most 4 per section, in the fixed order', () => {
    const many = (section: string, n: number, score: number) =>
      Array.from({ length: n }, (_, i) => story(`${section}-${score}-${i}`, { section, score, image: undefined }));
    const pool = [story('lead', { score: 5, alsoCoveredBy: covered(3) }), ...many('rulebook', 6, 5), ...many('lab', 3, 4), ...many('money', 3, 3), ...many('drops', 2, 3)];
    const plan = (length: 'quick' | 'standard' | 'deep') => planIssue(pool, { ...base, length, sections: without('lightning') });

    expect(plan('quick').map((s) => [s.id, s.articles.length])).toEqual([['big-one', 1], ['rulebook', 4]]);
    expect(plan('standard').map((s) => [s.id, s.articles.length])).toEqual([['big-one', 1], ['money', 2], ['rulebook', 4], ['lab', 3]]);
    expect(plan('deep').map((s) => [s.id, s.articles.length])).toEqual([['big-one', 1], ['money', 3], ['rulebook', 4], ['lab', 3]]);
    expect(plan('standard').find((s) => s.id === 'rulebook')).toMatchObject({ title: 'Rulebook', category: 'rulebook' });
  });

  it('turns the best stories left over into Lightning Round one-liners, from any section, unless the reader turned it off', () => {
    const pool = [
      story('lead', { score: 5, alsoCoveredBy: covered(3) }),
      ...Array.from({ length: 5 }, (_, i) => story(`money-${i}`, { score: 4 })),
      story('hood', { section: 'hood', score: 5 }),
      story('drop-no-picture', { section: 'drops', score: 4, image: undefined, publishedAt: hoursAgo(1) }),
      ...Array.from({ length: 10 }, (_, i) => story(`filler-${i}`, { section: 'lab', score: 3, publishedAt: hoursAgo(4 + i) })),
    ];
    const quick = planIssue(pool, { ...base, length: 'quick' });
    expect(ids(quick, 'big-one')).toEqual(['lead']);
    expect(ids(quick, 'money')).toEqual(['money-0', 'money-1', 'money-2', 'money-3']);
    expect(ids(quick, 'lightning')).toEqual(['hood', 'drop-no-picture', 'money-4']);
    expect(quick.find((s) => s.id === 'lightning')).toMatchObject({ title: 'Lightning Round', category: 'lightning' });
    expect(ids(quick, 'hood')).toEqual([]);

    expect(ids(planIssue(pool, { ...base, length: 'standard' }), 'lightning')).toHaveLength(5);
    expect(ids(planIssue(pool, { ...base, length: 'deep' }), 'lightning')).toHaveLength(8);
    expect(planIssue(pool, { ...base, sections: without('lightning') }).map((s) => s.id)).not.toContain('lightning');
  });

  describe('the reader’s settings', () => {
    it('ranks stories inside each section by score plus the reader’s weight for their topic', () => {
      const pool = [
        story('lead', { score: 5, alsoCoveredBy: covered(3) }),
        story('business-4', { score: 4, topic: 'business' }),
        story('chips-3', { score: 3, topic: 'chips', publishedAt: hoursAgo(2) }),
        story('robots-4', { score: 4, topic: 'robots', publishedAt: hoursAgo(1) }),
      ];
      expect(ids(planIssue(pool, base), 'money')).toEqual(['robots-4', 'business-4', 'chips-3']);
      const tuned = planIssue(pool, { ...base, topicWeights: { chips: 1, robots: -1 } });
      expect(ids(tuned, 'money')).toEqual(['chips-3', 'business-4', 'robots-4']); // 4 (newer), 4, 3
    });

    it('never lets topic settings change The Big One', () => {
      const pool = [story('chips-giant', { score: 5, topic: 'chips', alsoCoveredBy: covered(3) }), story('liked', { score: 4, topic: 'robots' })];
      expect(ids(planIssue(pool, { ...base, topicWeights: { chips: -1, robots: 1 } }), 'big-one')).toEqual(['chips-giant']);
    });

    it('leaves out a section the reader switched off, while a big story from it can still be a one-liner', () => {
      const pool = [
        story('lead', { score: 5, alsoCoveredBy: covered(3) }),
        story('big-law', { section: 'rulebook', score: 5 }),
        story('small-law', { section: 'rulebook', score: 4 }),
        story('deal', { score: 3 }),
      ];
      const plan = planIssue(pool, { ...base, sections: without('rulebook') });
      expect(plan.map((s) => s.id)).toEqual(['big-one', 'money', 'lightning']);
      expect(ids(plan, 'lightning')).toEqual(['big-law']);
    });

    it('leaves out Try This when the reader switched it off', () => {
      const tool = { name: 'Gemini Live', what: 'Talk to Gemini.', url: 'https://g.test/live' };
      expect(planIssue([story('lead')], { ...base, sections: without('try'), tryThis: tool }).map((s) => s.id)).not.toContain('try');
    });

    it('gives builders Under the Hood, after Lab Notes', () => {
      const pool = [story('lead', { score: 5, alsoCoveredBy: covered(3) }), story('kv-cache', { section: 'hood', score: 4 }), story('paper', { section: 'lab', score: 4 })];
      const plan = planIssue(pool, { ...base, level: 'builder', sections: BUILDER });
      expect(plan.map((s) => s.id)).toEqual(['big-one', 'lab', 'hood']);
      expect(plan.find((s) => s.id === 'hood')).toMatchObject({ title: 'Under the Hood' });
    });

    it('leads builders with an engineering story when it is the biggest, but never curious readers', () => {
      const pool = [story('open-weights', { section: 'hood', score: 5, alsoCoveredBy: covered(3) }), story('launch', { section: 'drops', score: 4 })];
      expect(ids(planIssue(pool, { ...base, level: 'builder', sections: BUILDER }), 'big-one')).toEqual(['open-weights']);
      expect(ids(planIssue(pool, base), 'big-one')).toEqual(['launch']);
    });
  });

  describe('the builder lean', () => {
    it('leads builders with the model launch, and curious readers with the more-covered consumer feature', () => {
      const pool = [
        story('phone-feature', { section: 'drops', topic: 'everyday', score: 4, alsoCoveredBy: covered(2) }), // 4 x 3
        story('model-launch', { section: 'drops', topic: 'models', score: 4, alsoCoveredBy: covered(1) }), // 4 x 2
      ];
      expect(ids(planIssue(pool, { ...base, level: 'builder', sections: BUILDER }), 'big-one')).toEqual(['model-launch']);
      expect(ids(planIssue(pool, base), 'big-one')).toEqual(['phone-feature']);
    });

    it('still leads builders with a story far more outlets covered, whatever its subject', () => {
      const pool = [
        story('ai-act', { section: 'rulebook', topic: 'policy', score: 5, alsoCoveredBy: covered(5) }),
        story('kv-cache', { section: 'hood', topic: 'models', score: 5 }),
      ];
      expect(ids(planIssue(pool, { ...base, level: 'builder', sections: BUILDER }), 'big-one')).toEqual(['ai-act']);
    });

    it('puts startup news ahead of jobs commentary for builders when they score the same', () => {
      const pool = [
        story('lead', { score: 5, alsoCoveredBy: covered(3) }),
        story('seed-round', { topic: 'business', score: 4, publishedAt: hoursAgo(2) }),
        story('jobs-report', { topic: 'work', score: 4, publishedAt: hoursAgo(1) }),
      ];
      expect(ids(planIssue(pool, base), 'money')).toEqual(['jobs-report', 'seed-round']); // newer first
      expect(ids(planIssue(pool, { ...base, level: 'builder', sections: BUILDER }), 'money')).toEqual(['seed-round', 'jobs-report']);
    });

    it('gives way to a builder’s own settings: a topic they set to Less stays down', () => {
      const pool = [
        story('lead', { score: 5, alsoCoveredBy: covered(3) }),
        story('seed-round', { topic: 'business', score: 4 }),
        story('jobs-report', { topic: 'work', score: 4 }),
      ];
      const plan = planIssue(pool, { ...base, level: 'builder', sections: BUILDER, topicWeights: { business: -1 } });
      expect(ids(plan, 'money')).toEqual(['jobs-report', 'seed-round']);
    });
  });

  describe('Outside Your Bubble', () => {
    const pool = [
      story('lead', { score: 5, alsoCoveredBy: covered(3) }),
      story('robots-strong', { section: 'lab', topic: 'robots', score: 4, alsoCoveredBy: covered(1) }),
      story('robots-weak', { section: 'lab', topic: 'robots', score: 3, alsoCoveredBy: covered(5) }),
      ...Array.from({ length: 9 }, (_, i) => story(`money-${i}`, { section: i < 4 ? 'money' : i < 8 ? 'rulebook' : 'drops', score: 4 })),
    ];
    const opts = { ...base, sections: without('lightning'), topicWeights: { robots: -1 }, bubble: ['robots'] };

    it('picks one strong story from a topic the reader set to Less, after the sections and before Try This', () => {
      const plan = planIssue(pool, opts);
      expect(ids(plan, 'bubble')).toEqual(['robots-strong']);
      expect(plan.find((s) => s.id === 'bubble')).toMatchObject({ title: 'Outside Your Bubble', description: 'You set Robots & Physical AI to Less, but this one is worth a look.' });
      expect(plan.map((s) => s.id).at(-1)).toBe('bubble');
    });

    it('skips a story already in the issue, and has nothing when no story from those topics is strong', () => {
      const weak = pool.filter((a) => a.id !== 'robots-strong');
      expect(planIssue(weak, opts).map((s) => s.id)).not.toContain('bubble');
      const inIssue = planIssue(pool, { ...opts, length: 'deep' });
      expect(ids(inIssue, 'lab')).toContain('robots-strong');
      expect(inIssue.map((s) => s.id)).not.toContain('bubble');
      expect(planIssue(pool, { ...opts, bubble: [] }).map((s) => s.id)).not.toContain('bubble');
    });
  });

  it('puts stories from outlets readers flagged after the rest, without leaving them out', () => {
    const pool = [
      story('hype-lead', { source: 'Hype Daily', score: 5, alsoCoveredBy: covered(4) }),
      story('hype-money', { source: 'Hype Daily', score: 5 }),
      story('lead', { score: 4 }),
      story('money', { score: 3 }),
    ];
    const plan = planIssue(pool, { ...base, demoted: new Set(['Hype Daily']) });
    expect(ids(plan, 'big-one')).toEqual(['lead']);
    expect(ids(plan, 'money')).toEqual(['money', 'hype-lead', 'hype-money']);
  });

  it('keeps "the other side" on the first two opinion pieces in the issue only', () => {
    const take = (id: string, score: number) => story(id, { score, opinion: true, otherSide: `Against ${id}` });
    const pool = [take('a', 5), take('b', 4), take('c', 3), story('plain', { score: 3 })];
    const sides = planIssue(pool, base).flatMap((s) => s.articles.map((a) => [a.id, a.otherSide ?? null]));
    expect(sides).toEqual([['a', 'Against a'], ['b', 'Against b'], ['c', null], ['plain', null]]);
    expect(pool[2].otherSide).toBe('Against c'); // the shared library copy is left alone
  });

  it('closes with Try This, written up from the story the tool came from', () => {
    const launch = story('launch', { section: 'drops', topic: 'everyday', source: 'The Verge', publishedAt: hoursAgo(24 * 5) });
    const tool = { name: 'Gemini Live', what: 'Talk to Gemini about what your camera sees.', url: launch.url };
    const plan = planIssue([story('lead', { score: 5 }), launch], { ...base, tryThis: tool });
    expect(plan.at(-1)).toMatchObject({
      id: 'try',
      title: 'Try This',
      articles: [{ title: 'Gemini Live', summary: 'Talk to Gemini about what your camera sees.', url: launch.url, source: 'The Verge', topic: 'everyday' }],
    });
    expect(planIssue([story('lead')], base).map((s) => s.id)).not.toContain('try');
  });

  it('leaves out Try This when its story is already in the issue, so it isn’t shown twice', () => {
    const launch = story('launch', { section: 'drops', score: 4 });
    const tool = { name: 'Gemini Live', what: 'Talk to Gemini.', url: launch.url };
    const plan = planIssue([story('lead', { score: 5 }), launch], { ...base, tryThis: tool });
    expect(ids(plan, 'drops')).toEqual(['launch']);
    expect(plan.map((s) => s.id)).not.toContain('try');
  });

  it('never sends a story Claude scored below 3, but sends one it hasn’t scored yet', () => {
    const pool = [story('two', { score: 2 }), story('one', { score: 1 }), story('three'), story('unscored', { score: null }), story('no-score', { score: undefined })];
    expect(ids(planIssue(pool, { ...base, length: 'deep' })).sort()).toEqual(['no-score', 'three', 'unscored']);
  });

  describe('the reader’s window', () => {
    const seen = (id: string, seenHoursAgo: number, publishedHoursAgo = seenHoursAgo) =>
      story(id, { firstSeenAt: hoursAgo(seenHoursAgo), publishedAt: hoursAgo(publishedHoursAgo) });
    const plan = (pool: NewsletterArticle[], sinceHours = 24) => ids(planIssue(pool, { ...base, length: 'deep', since: hoursAgo(sinceHours) })).sort();

    it('gives a weekly reader stories from their whole week', () => {
      expect(plan([seen('monday', 24 * 6), seen('today', 2)], 24 * 7)).toEqual(['monday', 'today']);
    });

    it('leaves out what a daily reader already had yesterday', () => {
      expect(plan([seen('old', 30), seen('new', 2)])).toEqual(['new']);
    });

    it('counts a story by when it was first seen, so a backdated post still reaches the reader', () => {
      expect(plan([seen('backdated', 2, 30)])).toEqual(['backdated']);
    });

    it('leaves out an old post that was only just found', () => {
      expect(plan([seen('ancient', 2, 24 * 5)])).toEqual([]);
    });

    it('leaves out a story first seen at the very moment of the last brief', () => {
      expect(plan([seen('edge', 24)])).toEqual([]);
    });
  });
});
