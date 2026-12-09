import { describe, it, expect } from 'vitest';
import { milestone, suggestTopics, lifecycleStep } from './lifecycle';

const NOW = new Date('2026-12-07T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe('milestone', () => {
  it('marks the first, 10th, 50th and 100th issue', () => {
    const at = (issueNumber: number) => milestone({ issueNumber, joinedAt: daysAgo(100), now: NOW, anniversariesShown: [] });
    expect(at(1)).toEqual({ kind: 'first' });
    expect(at(10)).toEqual({ kind: 'issue', number: 10 });
    expect(at(50)).toEqual({ kind: 'issue', number: 50 });
    expect(at(100)).toEqual({ kind: 'issue', number: 100 });
    expect(at(11)).toBeNull();
    expect(at(200)).toBeNull();
  });

  it('marks each yearly anniversary once, in the month after it', () => {
    const at = (joined: number, shown: number[] = []) =>
      milestone({ issueNumber: 7, joinedAt: daysAgo(joined), now: NOW, anniversariesShown: shown });
    expect(at(370)).toEqual({ kind: 'anniversary', years: 1 });
    expect(at(370, [1])).toBeNull();
    expect(at(360)).toBeNull();
    expect(at(365 + 45)).toBeNull(); // too late to mention
    expect(at(2 * 365 + 3, [1])).toEqual({ kind: 'anniversary', years: 2 });
  });
});

describe('suggestTopics', () => {
  const click = (topic: string, url: string) => ({ topic, url });

  it('suggests up to two topics the reader clicked but hasn’t set, most clicked first', () => {
    const clicks = [
      click('business', 'a'), click('business', 'b'),
      click('science', 'c'), click('science', 'd'), click('science', 'e'),
      click('chips', 'f'),
      click('robots', 'g'), click('robots', 'h'), click('robots', 'i'), click('robots', 'j'),
    ];
    expect(suggestTopics(clicks, ['robots'])).toEqual(['science', 'business']);
  });

  it('needs two different stories, and ignores anything that isn’t one of the brief’s topics', () => {
    expect(suggestTopics([click('chips', 'a'), click('chips', 'a'), click('misc', 'b'), click('misc', 'c')], [])).toEqual([]);
    expect(suggestTopics([click('crypto', 'a'), click('crypto', 'd')], [])).toEqual([]);
    expect(suggestTopics([click('chips', 'a'), click('chips', 'a'), click('chips', 'd')], [])).toEqual(['chips']);
  });
});

describe('lifecycleStep', () => {
  // Lifecycle emails go out four hours after the reader's brief, so they never land together.
  const reader = (over: Partial<Parameters<typeof lifecycleStep>[0]> = {}) =>
    lifecycleStep({
      now: NOW,
      localHour: 12,
      briefHour: 8,
      paused: false,
      confirmedAt: daysAgo(200),
      tuneSent: true,
      lastEngagedAt: daysAgo(3),
      briefsSinceEngaged: 0,
      winBackAskedAt: null,
      ...over,
    });

  it('sends "Tune your brief" once, a week after confirming, four hours after the brief', () => {
    expect(reader({ confirmedAt: daysAgo(8), tuneSent: false })).toBe('tune');
    expect(reader({ confirmedAt: daysAgo(8), tuneSent: false, localHour: 8 })).toBeNull();
    expect(reader({ confirmedAt: daysAgo(5), tuneSent: false })).toBeNull();
    expect(reader({ confirmedAt: daysAgo(8), tuneSent: true })).toBeNull();
    expect(reader({ confirmedAt: daysAgo(90), tuneSent: false })).toBeNull(); // readers from before this existed
  });

  it('checks in after 60 quiet days and at least four unread briefs', () => {
    expect(reader({ lastEngagedAt: daysAgo(61), briefsSinceEngaged: 40 })).toBe('winback');
    expect(reader({ lastEngagedAt: daysAgo(59), briefsSinceEngaged: 40 })).toBeNull();
    expect(reader({ lastEngagedAt: daysAgo(61), briefsSinceEngaged: 3 })).toBeNull(); // a monthly reader, too soon to tell
    expect(reader({ lastEngagedAt: daysAgo(61), briefsSinceEngaged: 40, localHour: 9 })).toBeNull();
  });

  it('pauses 14 days after checking in if nothing changed, and starts over if the reader came back', () => {
    const asked = { lastEngagedAt: daysAgo(80), briefsSinceEngaged: 40 };
    expect(reader({ ...asked, winBackAskedAt: daysAgo(10) })).toBeNull();
    expect(reader({ ...asked, winBackAskedAt: daysAgo(15) })).toBe('pause');
    expect(reader({ ...asked, winBackAskedAt: daysAgo(15), localHour: 3 })).toBe('pause'); // pausing sends nothing, so any hour
    expect(reader({ lastEngagedAt: daysAgo(5), winBackAskedAt: daysAgo(15) })).toBeNull();
  });

  it('leaves paused readers alone', () => {
    expect(reader({ paused: true, confirmedAt: daysAgo(8), tuneSent: false })).toBeNull();
    expect(reader({ paused: true, lastEngagedAt: daysAgo(80), briefsSinceEngaged: 40, winBackAskedAt: daysAgo(15) })).toBeNull();
  });
});
