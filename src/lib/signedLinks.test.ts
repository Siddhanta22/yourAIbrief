import { describe, it, expect, beforeAll } from 'vitest';
import { buildUnsubscribeUrl, verifyUnsubscribe, buildClickUrl, verifyClick } from './signedLinks';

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
