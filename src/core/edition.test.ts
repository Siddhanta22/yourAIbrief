import { describe, it, expect } from 'vitest';
import { pickEdition } from './edition';

const day = (d: string, count: number) => ({ day: d, stories: Array.from({ length: count }, (_, i) => ({ url: `https://n.test/${d}/${i}` })) });

describe('pickEdition', () => {
  it('shows today’s edition once it has enough stories for a Read-length brief', () => {
    expect(pickEdition([day('2026-12-08', 15), day('2026-12-07', 30)])).toEqual({ day: '2026-12-08', fillingUp: null });
  });

  it('shows yesterday’s while today’s is still filling up, and says so', () => {
    expect(pickEdition([day('2026-12-08', 3), day('2026-12-07', 30)])).toEqual({ day: '2026-12-07', fillingUp: '2026-12-08' });
  });

  it('falls back to the newest edition when none is full yet, as on a brand-new site', () => {
    expect(pickEdition([day('2026-12-08', 2), day('2026-12-07', 5)])).toEqual({ day: '2026-12-08', fillingUp: null });
  });

  it('has nothing to show before the first edition is saved', () => {
    expect(pickEdition([])).toBeNull();
  });
});

import { layEdition, readingMinutes } from './edition';
import type { DailyStory } from './dailyBrief';

const words = (n: number) => Array.from({ length: n }, () => 'w').join(' ');
const ranked = (sections: string[]): DailyStory[] =>
  sections.map((section, i) => ({
    url: `https://n.test/${i}`,
    title: words(2),
    summary: words(100),
    source: 'TechCrunch',
    publishedAt: '2026-12-08T08:00:00Z',
    whyItMatters: words(8),
    builderWhy: words(8),
    alsoCoveredBy: [],
    section,
  }));
const thirty = ranked(Array.from({ length: 30 }, (_, i) => ['drops', 'money', 'rulebook', 'lab', 'hood'][i % 5]));

describe('layEdition', () => {
  it('lays a Read edition out like the Read brief: The Big One, 9 full stories, 5 one-liners', () => {
    const e = layEdition(thirty, 'curious', 'standard');
    expect(e.bigOne?.url).toBe('https://n.test/0');
    expect(e.sections.flatMap((s) => s.stories)).toHaveLength(9);
    expect(e.lightning).toHaveLength(5);
  });

  it('groups the full stories into the brief’s sections, in the brief’s order', () => {
    // Without Under the Hood, ranked 1-9 are 1 money, 2 rulebook, 3 lab, 5 drops,
    // 6 money, 7 rulebook, 8 lab, 10 drops, 11 money.
    const e = layEdition(thirty, 'curious', 'standard');
    expect(e.sections.map((s) => s.label)).toEqual(['Fresh Drops', 'Follow the Money', 'Rulebook', 'Lab Notes']);
    expect(e.sections[0].stories.map((s) => s.url)).toEqual(['https://n.test/5', 'https://n.test/10']);
  });

  it('leaves Under the Hood out for readers keeping up, and in for builders, as their briefs do', () => {
    const e = layEdition(thirty, 'curious', 'deep');
    const shown = [e.bigOne!, ...e.sections.flatMap((s) => s.stories), ...e.lightning];
    expect(shown.some((s) => s.section === 'hood')).toBe(false);
    expect(e.sections.map((s) => s.label)).not.toContain('Under the Hood');
    expect(layEdition(thirty, 'builder', 'deep').sections.map((s) => s.label)).toContain('Under the Hood');
  });

  it('lists the day’s other stories under More from this day, best first, so every saved story is on the page', () => {
    const e = layEdition(thirty, 'curious', 'standard');
    const shown = [e.bigOne!, ...e.sections.flatMap((s) => s.stories), ...e.lightning];
    expect(shown).toHaveLength(15);
    expect(e.more).toHaveLength(15);
    expect(new Set([...shown, ...e.more].map((s) => s.url)).size).toBe(30);
    // In rank order, Under the Hood included: 4, 9 and 14 are hood, which this edition skips.
    expect(e.more.slice(0, 3).map((s) => s.url)).toEqual(['https://n.test/4', 'https://n.test/9', 'https://n.test/14']);
  });

  it('has nothing more when the length shows every story', () => {
    expect(layEdition(thirty.slice(0, 10), 'builder', 'deep').more).toEqual([]);
  });

  it('files a story saved before sections existed under Fresh Drops', () => {
    const old = ranked(['drops', 'drops']).map(({ section: _, ...s }) => s);
    expect(layEdition(old, 'curious', 'quick').sections.map((s) => s.label)).toEqual(['Fresh Drops']);
  });

  it('shows the first real number among the full stories, and none when no story has one', () => {
    const withFigure = thirty.map((s, i) => (i === 3 ? { ...s, figure: { value: '$2B', label: 'raised' } } : s));
    expect(layEdition(withFigure, 'builder', 'standard').number).toMatchObject({ value: '$2B', label: 'raised', url: 'https://n.test/3' });
    expect(layEdition(thirty, 'builder', 'standard').number).toBeNull();
  });
});

describe('the other side', () => {
  it('appears on at most two opinion pieces, the highest ranked, as in the brief', () => {
    const opinions = thirty.map((s) => ({ ...s, otherSide: 'Critics say otherwise.' }));
    const e = layEdition(opinions, 'curious', 'standard');
    const written = [e.bigOne!, ...e.sections.flatMap((s) => s.stories)];
    expect(written.filter((s) => s.otherSide).map((s) => s.url)).toEqual(['https://n.test/0', 'https://n.test/1']);
  });
});

describe('readingMinutes', () => {
  // Each full story is 110 words (2 title, 100 summary, 8 why it matters) and each one-liner 2, read at 230 a minute.
  it('times each length from the words it shows', () => {
    expect(readingMinutes(thirty, 'builder')).toEqual({ quick: 2, standard: 5, deep: 8 });
  });
});

describe('the builder lean', () => {
  // Ranked by coverage, as the day is saved: most-covered first.
  const story = (id: string, section: string, topic: string, outlets: number): DailyStory => ({
    url: `https://n.test/${id}`,
    title: id,
    summary: 'A summary.',
    source: 'TechCrunch',
    publishedAt: '2026-12-08T08:00:00Z',
    whyItMatters: null,
    alsoCoveredBy: Array.from({ length: outlets - 1 }, (_, i) => ({ source: `Outlet ${i}`, url: `https://o.test/${id}/${i}` })),
    section,
    topic,
  });

  it('leads builders with the model release, and readers keeping up with the more-covered consumer story', () => {
    const day = [story('camera-ai', 'drops', 'everyday', 3), story('open-model', 'drops', 'models', 2), story('filler', 'lab', 'science', 1)];
    expect(layEdition(day, 'builder', 'standard').bigOne?.title).toBe('open-model');
    expect(layEdition(day, 'curious', 'standard').bigOne?.title).toBe('camera-ai');
  });

  it('counts startup news as builder news: a funding round beats a consumer feature with the same coverage', () => {
    const day = [story('camera-ai', 'drops', 'everyday', 2), story('seed-round', 'money', 'business', 2)];
    expect(layEdition(day, 'builder', 'standard').bigOne?.title).toBe('seed-round');
  });

  it('still leads builders with a story nearly every outlet covered, whatever its subject', () => {
    const day = [story('ai-law', 'rulebook', 'policy', 12), story('inference-trick', 'hood', 'models', 2), story('agent-sdk', 'drops', 'agents', 2)];
    expect(layEdition(day, 'builder', 'standard').bigOne?.title).toBe('ai-law');
  });

  it('leads with the best story that has a picture, as the email does, and keeps the one without in its section', () => {
    const pictured = (s: DailyStory) => ({ ...s, image: 'https://img.test/1.jpg' });
    const day = [story('paper', 'lab', 'models', 3), pictured(story('open-model', 'drops', 'models', 2))];
    for (const level of ['builder', 'curious'] as const) {
      const e = layEdition(day, level, 'standard');
      expect(e.bigOne?.title).toBe('open-model');
      expect(e.sections.flatMap((s) => s.stories).map((s) => s.title)).toEqual(['paper']);
    }
  });

  it('gives The Big One its other side first, even when it was ranked below other opinion pieces', () => {
    const opinion = (s: DailyStory) => ({ ...s, otherSide: 'Critics say otherwise.' });
    const day = [opinion(story('a', 'lab', 'models', 3)), opinion(story('b', 'lab', 'models', 2)), { ...opinion(story('c', 'drops', 'models', 1)), image: 'https://img.test/c.jpg' }];
    const e = layEdition(day, 'curious', 'standard');
    expect(e.bigOne?.title).toBe('c');
    expect([e.bigOne!, ...e.sections.flatMap((s) => s.stories)].filter((s) => s.otherSide).map((s) => s.title)).toEqual(['c', 'a']);
  });

  it('leads with the top story when no story has a picture', () => {
    expect(layEdition([story('a', 'drops', 'models', 2), story('b', 'drops', 'models', 1)], 'builder', 'standard').bigOne?.title).toBe('a');
  });

  it('is a nudge, not a filter: a policy story six outlets covered beats a one-outlet engineering post', () => {
    const day = [story('ai-act', 'rulebook', 'policy', 6), story('kv-cache', 'hood', 'agents', 1)];
    expect(layEdition(day, 'builder', 'standard').bigOne?.title).toBe('ai-act');
  });

  it('files a story saved without a section under Fresh Drops for the lean too', () => {
    const old = { ...story('old-launch', 'drops', 'models', 2), section: undefined };
    const day = [old, story('new-launch', 'drops', 'models', 2)];
    expect(layEdition(day, 'builder', 'standard').bigOne?.title).toBe('old-launch');
  });

  it('keeps the other side on the two opinion pieces builders see first', () => {
    const opinion = (s: DailyStory) => ({ ...s, otherSide: 'Critics say otherwise.' });
    const day = [opinion(story('op-culture', 'drops', 'culture', 2)), opinion(story('op-models', 'hood', 'models', 2)), opinion(story('op-agents', 'drops', 'agents', 2))];
    const e = layEdition(day, 'builder', 'standard');
    const written = [e.bigOne!, ...e.sections.flatMap((s) => s.stories)];
    expect(written.filter((s) => s.otherSide).map((s) => s.title).sort()).toEqual(['op-agents', 'op-models']);
  });

  it('keeps the saved order among stories the lean treats alike', () => {
    const day = [story('a', 'drops', 'models', 1), story('b', 'drops', 'models', 1), story('c', 'drops', 'models', 1)];
    const e = layEdition(day, 'builder', 'standard');
    expect([e.bigOne!, ...e.sections.flatMap((s) => s.stories)].map((s) => s.title)).toEqual(['a', 'b', 'c']);
  });
});
