import { describe, expect, it } from 'vitest';
import { issueWindowStart } from './issueWindow';

const NOW = new Date('2026-12-07T08:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 3600_000);

describe('issueWindowStart', () => {
  it('gives a new reader the last 24 hours', () => {
    expect(issueWindowStart({ lastSentAt: null, pausedUntil: null, now: NOW })).toEqual(daysAgo(1));
  });

  it('starts a daily reader at their last brief', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(1), pausedUntil: null, now: NOW })).toEqual(daysAgo(1));
  });

  it('gives a weekly reader their whole week, and a monthly reader their whole month', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(7), pausedUntil: null, now: NOW })).toEqual(daysAgo(7));
    expect(issueWindowStart({ lastSentAt: daysAgo(31), pausedUntil: null, now: NOW })).toEqual(daysAgo(31));
  });

  it('never reaches back more than 35 days', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(90), pausedUntil: null, now: NOW })).toEqual(daysAgo(35));
  });

  it('gives a reader back from a pause at most the last 7 days', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(30), pausedUntil: daysAgo(0.5).toISOString(), now: NOW })).toEqual(daysAgo(7));
  });

  it('keeps a short gap after a pause as it was', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(3), pausedUntil: daysAgo(1).toISOString(), now: NOW })).toEqual(daysAgo(3));
  });

  it('treats a reader who is still paused, or whose pause date is unreadable, like any other', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(20), pausedUntil: new Date(NOW.getTime() + 3600_000).toISOString(), now: NOW })).toEqual(daysAgo(20));
    expect(issueWindowStart({ lastSentAt: daysAgo(20), pausedUntil: 'not a date', now: NOW })).toEqual(daysAgo(20));
  });

  it('caps at exactly 7 days after a pause and 35 days otherwise', () => {
    expect(issueWindowStart({ lastSentAt: daysAgo(7), pausedUntil: daysAgo(1).toISOString(), now: NOW })).toEqual(daysAgo(7));
    expect(issueWindowStart({ lastSentAt: daysAgo(35), pausedUntil: null, now: NOW })).toEqual(daysAgo(35));
  });
});
