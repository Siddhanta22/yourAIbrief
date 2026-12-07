import { describe, it, expect, beforeAll } from 'vitest';
import { buildUnsubscribeUrl, verifyUnsubscribe, buildClickUrl, verifyClick, buildPreferencesUrl, verifyPreferences, buildRecapShareUrl, readRecapShare, buildVoteUrl, readVote, buildQuizUrl, readQuiz, buildViewUrl, verifyView } from './signedLinks';

const BASE = 'https://brief.example';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});

function params(url: string) {
  return new URL(url).searchParams;
}

describe('unsubscribe links', () => {
  it('only work for the address they were issued to', () => {
    const p = params(buildUnsubscribeUrl(BASE, 'alice@example.com'));

    expect(verifyUnsubscribe(p.get('email')!, p.get('sig')!)).toBe(true);
    expect(verifyUnsubscribe('bob@example.com', p.get('sig')!)).toBe(false);
    expect(verifyUnsubscribe('alice@example.com', 'forged')).toBe(false);
    expect(verifyUnsubscribe('alice@example.com', null)).toBe(false);
  });
});

describe('click-tracking links', () => {
  it('only redirect to the article they were issued for', () => {
    const p = params(buildClickUrl(BASE, 'issue-1', 'https://news.example/story'));

    expect(verifyClick(p.get('nId')!, p.get('url')!, p.get('sig')!)).toBe(true);
    expect(verifyClick('issue-1', 'https://evil.example/login', p.get('sig')!)).toBe(false);
    expect(verifyClick('issue-2', p.get('url')!, p.get('sig')!)).toBe(false);
  });

  it('cannot be reused as an unsubscribe link', () => {
    const p = params(buildClickUrl(BASE, 'alice@example.com', ''));
    expect(verifyUnsubscribe('alice@example.com', p.get('sig')!)).toBe(false);
  });
});

describe('preferences links', () => {
  it('open the reader’s own settings, and stop working if the address is changed', () => {
    const url = new URL(buildPreferencesUrl('https://brief.example', 'sam@example.com', 'quick'));
    expect(url.pathname).toBe('/preferences');
    expect(url.searchParams.get('offer')).toBe('quick');
    const sig = url.searchParams.get('sig');
    expect(verifyPreferences('sam@example.com', sig)).toBe(true);
    expect(verifyPreferences('someone-else@example.com', sig)).toBe(false);
  });

  it('cannot be swapped with an unsubscribe signature', () => {
    const unsub = new URL(buildUnsubscribeUrl('https://brief.example', 'sam@example.com'));
    expect(verifyPreferences('sam@example.com', unsub.searchParams.get('sig'))).toBe(false);
  });
});

describe('recap share links', () => {
  const recap = { year: 2026, briefs: 212, linksOpened: 34, topTopic: 'research' };

  it('carry only the numbers, and reject edited numbers', () => {
    const url = new URL(buildRecapShareUrl(BASE, recap));
    expect(url.pathname).toBe('/year/2026');
    expect(url.search).not.toMatch(/@|email|user/i);
    expect(readRecapShare(2026, url.searchParams)).toEqual(recap);

    url.searchParams.set('b', '999');
    expect(readRecapShare(2026, url.searchParams)).toBeNull();
  });
});

describe('vote links', () => {
  it('record a vote on one story in one issue, and reject any edit', () => {
    const url = new URL(buildVoteUrl(BASE, 'issue-1', 'https://news.example/a?x=1&y=2', 'down'));
    expect(url.pathname).toBe('/feedback');
    const p = url.searchParams;
    expect(readVote(p)).toEqual({ newsletterId: 'issue-1', url: 'https://news.example/a?x=1&y=2', vote: 'down' });

    for (const [key, value] of [['v', 'up'], ['n', 'issue-2'], ['u', 'https://evil.example']] as const) {
      const edited = new URLSearchParams(p);
      edited.set(key, value);
      expect(readVote(edited)).toBeNull();
    }
  });
});

describe('quiz links', () => {
  it('opens the quiz for one issue and day, with the tapped answer', () => {
    const p = params(buildQuizUrl(BASE, 'issue-1', 'extras-1', { question: 2, choice: 0 }));
    expect(readQuiz(p)).toEqual({ newsletterId: 'issue-1', extrasId: 'extras-1', question: 2, choice: 0 });
    expect(readQuiz(params(buildQuizUrl(BASE, 'issue-1', 'extras-1')))).toEqual({ newsletterId: 'issue-1', extrasId: 'extras-1', question: null, choice: null });
  });

  it('refuses a link pointed at another issue or quiz', () => {
    for (const [key, value] of [['n', 'issue-2'], ['x', 'extras-2']]) {
      const p = params(buildQuizUrl(BASE, 'issue-1', 'extras-1', { question: 0, choice: 1 }));
      p.set(key, value);
      expect(readQuiz(p)).toBeNull();
    }
  });
});

describe('view in browser links', () => {
  it('opens one issue, and only that one', () => {
    const url = new URL(buildViewUrl(BASE, 'issue-1'));
    expect(url.pathname).toBe('/issue/issue-1');
    expect(verifyView('issue-1', url.searchParams.get('sig'))).toBe(true);
    expect(verifyView('issue-2', url.searchParams.get('sig'))).toBe(false);
  });
});
