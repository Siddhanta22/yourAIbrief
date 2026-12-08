import { describe, it, expect } from 'vitest';
import { StoryTally, readerRecap } from './recap';

const NOW = new Date('2026-12-15T12:00:00Z');
const story = (url: string, category?: string) => ({ title: `Story ${url}`, url: `https://n.test/${url}`, source: 'n.test', ...(category ? { category } : {}) });
const issue = (day: string, clicks: number, sections: unknown) => ({ publishedAt: new Date(`${day}T09:00:00Z`), clicks, sections });
const researchIssue = (day: string, clicks = 1) =>
  issue(day, clicks, [
    { category: 'research', articles: [story('r1'), story('r2')] },
    { category: 'misc', articles: [story('p1', 'policy')] },
  ]);

describe('readerRecap', () => {
  const fiveIssues = ['2026-03-01', '2026-05-01', '2026-07-01', '2026-09-01', '2026-11-01'].map((d) => researchIssue(d, 2));

  it('counts this year’s briefs and links opened, and the topic that filled them most', () => {
    const recap = readerRecap({ year: 2026, now: NOW, joinedAt: new Date('2026-01-10'), issues: [...fiveIssues, researchIssue('2025-12-30', 9)] });
    expect(recap).toEqual({ year: 2026, briefs: 5, linksOpened: 10, topTopic: 'research' });
  });

  it('counts the story’s own topic in the new email, not the section it sat in or the tool', () => {
    const newIssue = (day: string) =>
      issue(day, 1, [
        { category: 'big-one', articles: [{ ...story('b1'), topic: 'chips' }] },
        { category: 'money', articles: [{ ...story('m1'), topic: 'chips' }, { ...story('m2'), topic: 'policy' }] },
        { category: 'try', articles: [{ ...story('t1', 'misc') }] },
      ]);
    const days = ['2026-03-01', '2026-05-01', '2026-07-01', '2026-09-01', '2026-11-01'];
    expect(readerRecap({ year: 2026, now: NOW, joinedAt: new Date('2026-01-10'), issues: days.map(newIssue) })?.topTopic).toBe('chips');
  });

  it('skips readers with fewer than 5 briefs or who joined in the last month', () => {
    expect(readerRecap({ year: 2026, now: NOW, joinedAt: new Date('2026-01-10'), issues: fiveIssues.slice(0, 4) })).toBeNull();
    expect(readerRecap({ year: 2026, now: NOW, joinedAt: new Date('2026-11-20'), issues: fiveIssues })).toBeNull();
  });
});

describe('StoryTally', () => {
  it('ranks stories by how many briefs they appeared in this year, newest first on a tie', () => {
    const issues = [
      issue('2026-02-01', 0, [{ category: 'research', articles: [story('a'), story('b')] }]),
      issue('2026-02-02', 0, [{ category: 'research', articles: [story('a')] }, { category: 'misc', articles: [story('a', 'research')] }]),
      issue('2026-06-01', 0, [{ category: 'policy', articles: [story('c')] }]),
      issue('2025-12-31', 0, [{ category: 'policy', articles: [story('b'), story('b')] }]),
    ];
    // Added a page at a time, as the recap route does.
    const tally = new StoryTally(2026);
    tally.add(issues.slice(0, 2));
    tally.add(issues.slice(2));
    expect(tally.top(2)).toEqual([
      { title: 'Story a', url: 'https://n.test/a', source: 'n.test', briefs: 2 },
      { title: 'Story c', url: 'https://n.test/c', source: 'n.test', briefs: 1 },
    ]);
  });
});
