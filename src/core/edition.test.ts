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
    const e = layEdition(thirty, 'builder', 'standard');
    expect(e.bigOne?.url).toBe('https://n.test/0');
    expect(e.sections.flatMap((s) => s.stories)).toHaveLength(9);
    expect(e.lightning).toHaveLength(5);
  });

  it('groups the full stories into the brief’s sections, in the brief’s order', () => {
    // Ranked 1-9: money, rulebook, lab, hood, drops, money, rulebook, lab, hood.
    const e = layEdition(thirty, 'builder', 'standard');
    expect(e.sections.map((s) => s.label)).toEqual(['Fresh Drops', 'Follow the Money', 'Rulebook', 'Lab Notes', 'Under the Hood']);
    expect(e.sections[0].stories.map((s) => s.url)).toEqual(['https://n.test/5']);
  });

  it('leaves Under the Hood out for readers keeping up, as their brief does', () => {
    const e = layEdition(thirty, 'curious', 'deep');
    const shown = [e.bigOne!, ...e.sections.flatMap((s) => s.stories), ...e.lightning];
    expect(shown.some((s) => s.section === 'hood')).toBe(false);
    expect(e.sections.map((s) => s.label)).not.toContain('Under the Hood');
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
    const e = layEdition(opinions, 'builder', 'standard');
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
