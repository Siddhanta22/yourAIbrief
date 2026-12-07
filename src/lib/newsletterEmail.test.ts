import { describe, it, expect, beforeAll } from 'vitest';
import { renderNewsletterEmail } from './newsletterEmail';
import { verifyClick, verifyUnsubscribe } from './signedLinks';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});

const issue = {
  id: 'issue-1',
  title: 'Your AI Brief',
  summary: '1 curated story',
  sections: [
    {
      id: 'research',
      title: 'Research Breakthroughs',
      description: '',
      category: 'research',
      order: 0,
      articles: [
        {
          id: 'a',
          title: 'Model <script>alert(1)</script> & friends',
          summary: 'Uses "quotes" & <b>tags</b>',
          url: 'https://news.example/story?a=1&b=2',
          source: 'Nature <i>',
          publishedAt: new Date('2026-12-06T10:00:00Z'),
          tags: [],
          relevance: 1,
          category: 'research',
        },
      ],
    },
  ],
};

const render = () =>
  renderNewsletterEmail(issue, {
    baseUrl: 'https://brief.example',
    recipient: { email: 'alice@example.com', name: 'Alice' },
    frequency: 'daily',
  });

function hrefs(html: string): URL[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, '&')));
}

describe('renderNewsletterEmail', () => {
  it('escapes text that comes from news feeds', () => {
    const { html } = render();
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>tags</b>');
    expect(html).toContain('Model &lt;script&gt;alert(1)&lt;/script&gt; &amp; friends');
  });

  it('links each article through a signed click-tracking URL', () => {
    const link = hrefs(render().html).find((u) => u.pathname === '/api/track/click')!;
    const p = link.searchParams;
    expect(p.get('url')).toBe('https://news.example/story?a=1&b=2');
    expect(verifyClick(p.get('nId')!, p.get('url')!, p.get('sig'))).toBe(true);
  });

  it('includes a signed unsubscribe link and one-click unsubscribe headers', () => {
    const { html, headers } = render();
    const pageLink = hrefs(html).find((u) => u.pathname === '/unsubscribe')!;
    expect(verifyUnsubscribe(pageLink.searchParams.get('email')!, pageLink.searchParams.get('sig'))).toBe(true);

    const oneClick = new URL(headers['List-Unsubscribe'].replace(/^<|>$/g, ''));
    expect(oneClick.pathname).toBe('/api/unsubscribe');
    expect(verifyUnsubscribe(oneClick.searchParams.get('email')!, oneClick.searchParams.get('sig'))).toBe(true);
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
});

describe('issue date', () => {
  it("dates the issue in the subscriber's timezone, not the server's", () => {
    // 02:32 UTC on Dec 7 is still the evening of Dec 6 in New York.
    const { subject } = renderNewsletterEmail(issue, {
      baseUrl: 'https://brief.example',
      recipient: { email: 'alice@example.com', name: 'Alice' },
      date: new Date('2026-12-07T02:32:00Z'),
      timeZone: 'America/New_York',
    });
    expect(subject).toBe('Your AI Brief - Dec 6, 2026');
  });
});
