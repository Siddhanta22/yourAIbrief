import { describe, it, expect, beforeAll } from 'vitest';
import { renderRecapEmail } from './recapEmail';
import { readRecapShare } from './signedLinks';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});

const recap = { year: 2026, briefs: 212, linksOpened: 34, topTopic: 'research' };
const stories = [
  { title: 'Protein model <wins>', url: 'https://n.test/a', source: 'nature.com', briefs: 140 },
  { title: 'EU AI Act guidance', url: 'https://n.test/b', source: 'reuters.com', briefs: 97 },
];
const render = () => renderRecapEmail(recap, stories, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com', name: 'Sam Lee' } });
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, '&')));

describe('renderRecapEmail', () => {
  it('tells the reader their year in numbers, in both versions', () => {
    const { subject, html, text } = render();
    expect(subject).toBe('Sam, your 2026 in AI 🎁');
    for (const body of [html, text]) {
      expect(body).toContain('212');
      expect(body).toContain('34');
      expect(body).toContain('Research Breakthroughs');
    }
  });

  it('lists the year’s biggest stories, escaped, with links', () => {
    const { html } = render();
    expect(html).toContain('Protein model &lt;wins&gt;');
    expect(hrefs(html).map(String)).toContain('https://n.test/b');
  });

  it('offers a share link that shows exactly these numbers', () => {
    const share = hrefs(render().html).find((u) => u.pathname === '/year/2026')!;
    expect(readRecapShare(2026, share.searchParams)).toEqual(recap);
  });

  it('can be unsubscribed from like any brief', () => {
    const { html, headers } = render();
    expect(hrefs(html).some((u) => u.pathname === '/unsubscribe')).toBe(true);
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
});
