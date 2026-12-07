import { describe, it, expect } from 'vitest';
import { sectionOrder, topicToDrop, lowQualityOutlets } from './feedback';

const NOW = new Date('2026-12-07T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe('sectionOrder', () => {
  it('puts the topics a reader likes first, counting a vote above a click', () => {
    const order = sectionOrder(
      ['policy', 'research', 'startups'],
      [
        { url: 'a', topic: 'research', kind: 'click', at: daysAgo(1) },
        { url: 'b', topic: 'research', kind: 'click', at: daysAgo(1) },
        { url: 'c', topic: 'startups', kind: 'up', at: daysAgo(2) },
        { url: 'd', topic: 'policy', kind: 'down', at: daysAgo(1) },
      ],
      NOW
    );
    expect(order).toEqual(['startups', 'research', 'policy']);
  });

  it('counts a story once, by its latest vote, and ignores repeat clicks and old signals', () => {
    const order = sectionOrder(
      ['policy', 'research'],
      [
        { url: 'a', topic: 'research', kind: 'up', at: daysAgo(3) },
        { url: 'a', topic: 'research', kind: 'down', at: daysAgo(2) },
        { url: 'b', topic: 'policy', kind: 'click', at: daysAgo(1) },
        { url: 'b', topic: 'policy', kind: 'click', at: daysAgo(1) },
        { url: 'b', topic: 'policy', kind: 'click', at: daysAgo(1) },
        { url: 'c', topic: 'research', kind: 'up', at: daysAgo(200) },
      ],
      NOW
    );
    expect(order).toEqual(['policy', 'research']);
  });

  it('keeps the signup order when there is nothing to go on', () => {
    expect(sectionOrder(['policy', 'research'], [], NOW)).toEqual(['policy', 'research']);
  });
});

describe('topicToDrop', () => {
  const notMine = (topic: string, url: string, d: number) => ({ topic, url, at: daysAgo(d) });

  it('asks about a topic after three different stories were marked "Not my topic"', () => {
    const votes = [notMine('crypto', 'a', 5), notMine('crypto', 'b', 3), notMine('policy', 'c', 2)];
    expect(topicToDrop(['crypto', 'policy'], votes, [])).toBeNull();
    expect(topicToDrop(['crypto', 'policy'], [...votes, notMine('crypto', 'd', 1)], [])).toBe('crypto');
  });

  it('does not count the same story twice, a topic the reader already dropped, or votes from before the last time we asked', () => {
    const same = [notMine('crypto', 'a', 3), notMine('crypto', 'a', 2), notMine('crypto', 'b', 1)];
    expect(topicToDrop(['crypto'], same, [])).toBeNull();

    const three = [notMine('crypto', 'a', 5), notMine('crypto', 'b', 4), notMine('crypto', 'c', 3)];
    expect(topicToDrop(['policy'], three, [])).toBeNull();
    expect(topicToDrop(['crypto'], three, [{ topic: 'crypto', at: daysAgo(2) }])).toBeNull();
    expect(topicToDrop(['crypto'], three, [{ topic: 'policy', at: daysAgo(2) }])).toBe('crypto');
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
