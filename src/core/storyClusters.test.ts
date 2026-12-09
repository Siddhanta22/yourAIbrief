import { describe, it, expect } from 'vitest';
import { clusterStories } from './storyClusters';

const NOW = new Date('2026-12-07T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
const story = (url: string, title: string, source: string, h: number) => ({
  id: url, url, title, source, summary: '', publishedAt: hoursAgo(h), tags: [], relevance: 1, category: 'ai-news',
});

describe('clusterStories', () => {
  it('merges the same news from different outlets, led by the first to report it', () => {
    const merged = clusterStories([
      story('https://b.test/1', 'OpenAI releases GPT-6 with a new reasoning mode', 'The Verge', 2),
      story('https://c.test/1', 'Startup raises $40M for robot kitchens', 'TechCrunch', 3),
      story('https://a.test/1', 'OpenAI releases GPT-6, adding new reasoning mode', 'Reuters', 5),
      story('https://d.test/1', 'GPT-6 released by OpenAI with reasoning mode', 'Wired', 4),
    ]);
    expect(merged.map((s) => s.url)).toEqual(['https://c.test/1', 'https://a.test/1']);
    expect(merged[1].alsoCoveredBy).toEqual([
      { source: 'Wired', url: 'https://d.test/1' },
      { source: 'The Verge', url: 'https://b.test/1' },
    ]);
    expect(merged[0].alsoCoveredBy).toEqual([]);
  });

  it('keeps stories apart when they only share a few words, or are days apart', () => {
    const merged = clusterStories([
      story('https://a.test/1', 'OpenAI releases a new image model', 'Reuters', 1),
      story('https://b.test/1', 'Google releases a new image model', 'Wired', 2),
      story('https://c.test/1', 'OpenAI releases GPT-6 with a new reasoning mode', 'Reuters', 3),
      story('https://d.test/1', 'OpenAI releases GPT-6 with a new reasoning mode', 'Wired', 80),
    ]);
    expect(merged).toHaveLength(4);
  });

  it('does not list the lead’s own outlet as other coverage', () => {
    const merged = clusterStories([
      story('https://a.test/2', 'Nvidia earnings beat forecasts on AI chip demand', 'Reuters', 1),
      story('https://a.test/1', 'Nvidia earnings beat forecasts on AI chip demand', 'Reuters', 2),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].alsoCoveredBy).toEqual([]);
  });

  it('also merges stories Claude found to be the same news, however differently they are worded', () => {
    const merged = clusterStories(
      [
        story('https://v.test/1', 'OpenAI and Anthropic found weaknesses in internet cryptography', 'The Verge', 2),
        story('https://t.test/1', 'Newfound cryptography vulnerabilities aren’t an immediate threat, labs say', 'TechCrunch', 3),
        story('https://o.test/1', 'Joint statement on recent advances in cryptography', 'OpenAI', 6),
      ],
      new Map([
        ['https://v.test/1', 'https://o.test/1'],
        ['https://t.test/1', 'https://o.test/1'],
      ])
    );
    expect(merged.map((s) => s.url)).toEqual(['https://o.test/1']);
    expect(merged[0].alsoCoveredBy.map((o) => o.source)).toEqual(['TechCrunch', 'The Verge']);
  });

  it('never merges two stories from the same outlet on Claude’s say-so (they would hide one another)', () => {
    const merged = clusterStories(
      [
        story('https://t.test/2', 'SNL lampoons the hearing', 'TechCrunch', 2),
        story('https://t.test/1', 'Huang does not recall', 'TechCrunch', 6),
      ],
      new Map([['https://t.test/2', 'https://t.test/1']])
    );
    expect(merged).toHaveLength(2);
  });
});

