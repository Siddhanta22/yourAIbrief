import { describe, it, expect } from 'vitest';
import { chosenSettings, lowQualityOutlets, offerBuilderLevel, topicTaste, topicToTurnDown } from './feedback';

const NOW = new Date('2026-12-07T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe('topicTaste', () => {
  const vote = (url: string, topic: string, kind: 'up' | 'down' | 'click', d: number) => ({ url, topic, kind, at: daysAgo(d) });

  it('leaves every topic at Normal when there is nothing to go on', () => {
    expect(topicTaste({}, [], NOW).chips).toEqual({ setting: 'normal', byHand: false, weight: 0 });
  });

  it('moves a topic a little with each vote and click, counting a vote above a click', () => {
    const taste = topicTaste({}, [vote('a', 'chips', 'up', 1), vote('b', 'robots', 'down', 2), vote('c', 'science', 'click', 1)], NOW);
    expect(taste.chips.weight).toBe(0.15);
    expect(taste.robots.weight).toBe(-0.15);
    expect(taste.science.weight).toBe(0.05);
    expect(taste.chips.setting).toBe('normal'); // votes nudge; only the reader sets More or Less
  });

  it('counts a story once by its latest vote, ignores old signals, and never moves a topic far', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((u) => vote(u, 'chips', 'up', 1));
    expect(topicTaste({}, many, NOW).chips.weight).toBe(0.5);
    const changed = [vote('a', 'policy', 'up', 3), vote('a', 'policy', 'down', 2), vote('z', 'policy', 'up', 200)];
    expect(topicTaste({}, changed, NOW).policy.weight).toBe(-0.15);
  });

  it('lets a setting the reader chose win over their votes', () => {
    const taste = topicTaste({ robots: 'more', chips: 'less', policy: 'normal' }, [vote('a', 'robots', 'down', 1), vote('b', 'policy', 'up', 1)], NOW);
    expect(taste.robots).toEqual({ setting: 'more', byHand: true, weight: 1 });
    expect(taste.chips).toEqual({ setting: 'less', byHand: true, weight: -1 });
    expect(taste.policy).toEqual({ setting: 'normal', byHand: true, weight: 0 });
  });
});

describe('chosenSettings', () => {
  it('reads the topics a reader set by hand from their stored weights, ignoring topics that no longer exist', () => {
    const rows = [
      { category: 'robots', weight: -1 },
      { category: 'chips', weight: 1 },
      { category: 'work', weight: 0 },
      { category: 'crypto', weight: 1 },
    ];
    expect(chosenSettings(rows)).toEqual({ robots: 'less', chips: 'more', work: 'normal' });
  });
});

describe('topicToTurnDown', () => {
  const notMine = (topic: string, url: string, d: number) => ({ topic, url, at: daysAgo(d) });
  const normal = topicTaste({}, [], NOW);

  it('asks about a topic after three different stories were marked "Not my topic"', () => {
    const votes = [notMine('robots', 'a', 5), notMine('robots', 'b', 3), notMine('policy', 'c', 2)];
    expect(topicToTurnDown(normal, votes, [])).toBeNull();
    expect(topicToTurnDown(normal, [...votes, notMine('robots', 'd', 1)], [])).toBe('robots');
  });

  it('does not count the same story twice, a topic already at Less, or votes from before the last time we asked', () => {
    const same = [notMine('robots', 'a', 3), notMine('robots', 'a', 2), notMine('robots', 'b', 1)];
    expect(topicToTurnDown(normal, same, [])).toBeNull();

    const three = [notMine('robots', 'a', 5), notMine('robots', 'b', 4), notMine('robots', 'c', 3)];
    expect(topicToTurnDown(topicTaste({ robots: 'less' }, [], NOW), three, [])).toBeNull();
    expect(topicToTurnDown(normal, three, [{ topic: 'robots', at: daysAgo(2) }])).toBeNull();
    expect(topicToTurnDown(normal, three, [{ topic: 'policy', at: daysAgo(2) }])).toBe('robots');
  });
});

describe('offerBuilderLevel', () => {
  const at = (url: string, d: number) => ({ url, at: daysAgo(d) });
  const five = [at('a', 1), at('b', 2), at('c', 3), at('d', 4)];

  it('offers the builder version once a curious reader keeps opening technical stories or already knew the news', () => {
    expect(offerBuilderLevel({ level: 'curious', technicalReads: five, knewIt: [], lastAsked: null, now: NOW })).toBe(false);
    expect(offerBuilderLevel({ level: 'curious', technicalReads: five, knewIt: [at('e', 1)], lastAsked: null, now: NOW })).toBe(true);
  });

  it('counts a story once, only the last month, and only since the last time it asked', () => {
    const twice = [...five, at('a', 1)];
    expect(offerBuilderLevel({ level: 'curious', technicalReads: twice, knewIt: [], lastAsked: null, now: NOW })).toBe(false);
    const old = [...five, at('e', 40)];
    expect(offerBuilderLevel({ level: 'curious', technicalReads: old, knewIt: [], lastAsked: null, now: NOW })).toBe(false);
    const fresh = [...five, at('e', 1)];
    expect(offerBuilderLevel({ level: 'curious', technicalReads: fresh, knewIt: [], lastAsked: daysAgo(2), now: NOW })).toBe(false);
  });

  it('never offers it to a builder', () => {
    expect(offerBuilderLevel({ level: 'builder', technicalReads: [...five, at('e', 1)], knewIt: [], lastAsked: null, now: NOW })).toBe(false);
  });
});

describe('lowQualityOutlets', () => {
  const report = (source: string, userId: string, d: number) => ({ source, userId, at: daysAgo(d) });

  it('lowers an outlet once three different readers flag it within two weeks', () => {
    expect(lowQualityOutlets([report('Hype Daily', 'u1', 1), report('Hype Daily', 'u1', 2), report('Hype Daily', 'u2', 3)], NOW).size).toBe(0);
    expect(
      lowQualityOutlets([report('Hype Daily', 'u1', 1), report('Hype Daily', 'u2', 2), report('Hype Daily', 'u3', 3), report('Wired', 'u1', 1)], NOW)
    ).toEqual(new Set(['Hype Daily']));
  });

  it('lets an outlet back once the reports are more than two weeks old', () => {
    expect(lowQualityOutlets([report('Hype Daily', 'u1', 10), report('Hype Daily', 'u2', 12), report('Hype Daily', 'u3', 15)], NOW).size).toBe(0);
  });
});
