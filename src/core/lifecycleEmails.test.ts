import { describe, it, expect, beforeAll } from 'vitest';
import { renderTuneEmail, renderWinBackEmail, renderYoureInEmail } from './lifecycleEmails';
import { verifyPreferences } from './signedLinks';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});

const base = { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com', name: 'Sam Lee' } };
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const prefLinks = (html: string) =>
  hrefs(html)
    .filter((h) => h.startsWith('https://brief.example/preferences'))
    .map((h) => new URL(h).searchParams);

describe("renderYoureInEmail", () => {
  const render = (firstBriefAt: Date | null) =>
    renderYoureInEmail({
      ...base,
      firstBriefAt,
      timeZone: 'America/New_York',
      schedule: 'Every day at 8:00 AM (New York time)',
      topics: ['science', 'policy'],
      fromAddress: 'brief@youraibrief.com',
    });

  it('says when the first brief lands, in the reader’s own time', () => {
    const { subject, html, text } = render(new Date('2026-12-08T13:00:00Z'));
    expect(subject).toBe('Sam, you’re in 🎉');
    for (const body of [html, text]) expect(body).toContain('Tuesday, Dec 8 at 8:00 AM');
    expect(html).toContain('Science &amp; Health');
    expect(text).toContain('You’ll get more: Science & Health, Policy & Power');
  });

  it('asks to add the sending address to contacts and invites replies', () => {
    const { html, text } = render(null);
    expect(html).toContain('brief@youraibrief.com');
    expect(text).toContain('Hit reply');
    expect(html).toContain('Every day at 8:00 AM');
  });
});

describe('renderTuneEmail', () => {
  it('offers to turn each suggested topic up to More in one tap, through a confirm page', () => {
    const { subject, html, text } = renderTuneEmail({ ...base, suggestions: ['science', 'business'] });
    expect(subject).toBe('Sam, a week in: tune your brief 🎛️');
    expect(html).toContain('Science &amp; Health');
    expect(text).toContain('More Science & Health:');
    expect(text).not.toContain('aren’t in your topics');
    const adds = prefLinks(html).filter((p) => p.get('offer') === 'add');
    expect(adds.map((p) => p.get('topic'))).toEqual(['science', 'business']);
    expect(adds.every((p) => verifyPreferences(p.get('email')!, p.get('sig')))).toBe(true);
  });

  it('still helps tune length and topics when there is nothing to suggest, with a way to share', () => {
    const { html } = renderTuneEmail({ ...base, suggestions: [] });
    expect(prefLinks(html).some((p) => p.get('offer') === 'add')).toBe(false);
    expect(prefLinks(html).length).toBeGreaterThan(0);
    expect(hrefs(html).some((h) => h.startsWith('mailto:'))).toBe(true);
  });
});

describe('renderWinBackEmail', () => {
  it('asks whether to keep sending, with keep and weekly options, and says what happens otherwise', () => {
    const { subject, html, text } = renderWinBackEmail({ ...base, frequency: 'daily' });
    expect(subject).toBe('Still want your AI brief? 👋');
    expect(prefLinks(html).map((p) => p.get('offer'))).toEqual(expect.arrayContaining(['stay', 'weekly']));
    expect(text).toContain('14 days');
  });

  it('doesn’t offer weekly to someone who isn’t daily', () => {
    const { html } = renderWinBackEmail({ ...base, frequency: 'monthly' });
    expect(prefLinks(html).some((p) => p.get('offer') === 'weekly')).toBe(false);
  });

  it('can be unsubscribed from in one click, like every email here', () => {
    for (const { headers } of [
      renderWinBackEmail({ ...base, frequency: 'daily' }),
      renderTuneEmail({ ...base, suggestions: [] }),
      renderYoureInEmail({ ...base, firstBriefAt: null, timeZone: 'UTC', schedule: '', topics: [], fromAddress: 'b@x.test' }),
    ]) {
      expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    }
  });
});
