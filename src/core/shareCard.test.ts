import { describe, expect, it } from 'vitest';
import type { DailyStory } from './dailyBrief';
import { dayCard, headlineSize } from './shareCard';

// Filler to make a full edition (15 stories) after the ones a test names.
const filler = (n: number) => Array.from({ length: n }, (_, i) => story(`Filler ${i}`));

const story = (title: string, extra: Partial<DailyStory> = {}): DailyStory =>
  ({ title, url: `https://example.com/${encodeURIComponent(title)}`, alsoCoveredBy: [], ...extra }) as DailyStory;

describe('dayCard', () => {
  it('leads with the Big One readers keeping up see, and counts the rest', () => {
    const stories = [
      story('Chip export rules tighten', { section: 'hood', image: 'https://img/1.jpg' }),
      story('ChatGPT can book your flights'),
      story('OpenAI and Microsoft rewrite their deal', { image: 'https://img/2.jpg' }),
      ...filler(12),
    ];
    expect(dayCard('2026-12-09', stories)).toEqual({
      date: 'Wednesday, December 9, 2026',
      headline: 'OpenAI and Microsoft rewrite their deal',
      more: 'and 14 more stories',
    });
  });

  // Apps keep a link's first preview for days, so a day whose lead may still
  // change (a thin edition, as the homepage counts it) gets no headline card.
  it('has no card while the day is still filling up', () => {
    expect(dayCard('2026-12-09', [story('Lead'), ...filler(13)])).toBeNull();
    expect(dayCard('2026-12-09', [])).toBeNull();
  });
});

describe('headlineSize', () => {
  it('sets short headlines large and shrinks long ones to fit', () => {
    expect(headlineSize('OpenAI cuts API prices by half')).toBe(84);
    expect(headlineSize('OpenAI and Microsoft rewrite their deal over who owns AGI and what it means')).toBe(64);
    expect(headlineSize('x'.repeat(150))).toBe(52);
  });
});
