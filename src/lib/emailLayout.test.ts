import { describe, it, expect, beforeAll } from 'vitest';
import { renderNewsletterEmail } from './newsletterEmail';
import { renderRecapEmail } from './recapEmail';
import { renderTuneEmail, renderWinBackEmail, renderYoureInEmail } from './lifecycleEmails';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});

const base = { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com', name: 'Sam' } };
const story = (id: string) => ({
  id, title: `Story ${id}`, summary: 'Summary', url: `https://n.test/${id}`, source: 'nature.com',
  publishedAt: new Date('2026-12-07T09:00:00Z'), tags: [], relevance: 1, category: 'research',
});
const emails = () => [
  renderNewsletterEmail(
    { id: 'n1', title: 'Your AI Brief', summary: '', sections: [{ id: 'research', title: 'Research', description: 'd', category: 'research', order: 0, articles: [story('a'), story('b')] }] },
    {
      ...base,
      interests: ['research'],
      welcomeBack: true,
      askToDrop: 'crypto',
      milestone: { kind: 'first' },
      boxes: {
        number: { value: '29 million', label: 'AI songs removed', url: 'https://n.test/a' },
        term: { term: 'Inference', explanation: 'Running a trained model.', url: 'https://n.test/b' },
        quiz: { id: 'x', title: 'Friday quiz', questions: [{ question: 'Q?', choices: ['a', 'b', 'c'], answer: 0, explanation: 'e', url: 'https://n.test/a' }] },
      },
    }
  ),
  renderRecapEmail({ year: 2026, briefs: 9, linksOpened: 3, topTopic: 'research' }, [{ title: 't', url: 'https://n.test/a', source: 's', briefs: 2 }], base),
  renderTuneEmail({ ...base, suggestions: ['crypto'], interests: [] }),
  renderWinBackEmail({ ...base, frequency: 'daily' }),
  renderYoureInEmail({ ...base, firstBriefAt: null, timeZone: 'UTC', schedule: 'Every day', topics: ['research'], fromAddress: 'b@x.test' }),
];

// Colors meant to look the same in both themes: white text on the blue buttons,
// the buttons themselves, and footer grey, which reads well on either.
const SAME_IN_DARK = ['color:#ffffff', 'background:#2563eb', 'color:#94a3b8'];

describe('dark mode', () => {
  it('follows the device setting instead of letting mail apps invert colors', () => {
    for (const { html } of emails()) {
      expect(html).toContain('<meta name="color-scheme" content="light dark">');
      expect(html).toContain('@media (prefers-color-scheme: dark)');
    }
  });

  it('gives every color an email uses a dark-mode twin', () => {
    for (const { html } of emails()) {
      const dark = html.slice(html.indexOf('@media (prefers-color-scheme: dark)'), html.indexOf('</style>'));
      const inline = [...html.matchAll(/style="([^"]*)"/g)].flatMap((m) =>
        [...m[1].matchAll(/(?:^|[;\s])((?:color|background):#[0-9a-f]{6}|solid #[0-9a-f]{6})/gi)].map((c) => c[1].toLowerCase())
      );
      for (const color of new Set(inline)) {
        if (SAME_IN_DARK.includes(color)) continue;
        expect(dark, `no dark rule for ${color}`).toContain(`[style*="${color}"]`);
      }
    }
  });
});
