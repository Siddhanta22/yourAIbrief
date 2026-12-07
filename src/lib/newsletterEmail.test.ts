import { describe, it, expect, beforeAll } from 'vitest';
import { renderNewsletterEmail } from './newsletterEmail';
import { readQuiz, readVote, verifyClick, verifyUnsubscribe, verifyView } from './signedLinks';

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
    const { html, text } = renderNewsletterEmail(issue, {
      baseUrl: 'https://brief.example',
      recipient: { email: 'alice@example.com', name: 'Alice' },
      date: new Date('2026-12-07T02:32:00Z'),
      timeZone: 'America/New_York',
    });
    expect(html).toContain('Sunday, Dec 6');
    expect(text).toContain('Sunday, Dec 6');
    expect(html).toContain('Good evening, Alice');
  });
});

describe('newsletter copy', () => {
  const story = (id: string, title: string, summary = '') => ({
    id, title, summary, url: `https://news.example/${id}`, source: 'example.com',
    publishedAt: new Date('2026-12-06T08:00:00Z'), tags: [], relevance: 1, category: 'research',
  });
  const twoStories = {
    ...issue,
    sections: [{ ...issue.sections[0], articles: [story('a', 'Lead headline', 'Has a summary'), story('b', 'Second headline')] }],
  };
  const renderTwo = (name: string | null) =>
    renderNewsletterEmail(twoStories, {
      baseUrl: 'https://brief.example',
      recipient: { email: 'sam.lee@example.com', name },
      date: new Date('2026-12-06T13:00:00Z'),
      issueNumber: 12,
    });

  it('leads the subject with the top story and counts the rest', () => {
    expect(renderTwo('Sam').subject).toBe('Lead headline (+1 more)');
  });

  it('never greets someone by their email handle', () => {
    const { html } = renderTwo(null);
    expect(html).toContain('Good afternoon ');
    expect(html).not.toMatch(/Good afternoon,/);
    expect(html).not.toMatch(/Hi sam/i);
  });

  it('leaves out empty summaries instead of rendering a blank paragraph', () => {
    const { html } = renderTwo('Sam');
    expect(html).not.toMatch(/<p[^>]*>\s*<\/p>/);
  });

  it('invites replies and signs off as the team, in both versions', () => {
    const { html, text } = renderTwo('Sam');
    for (const body of [html, text]) {
      expect(body).toContain('Hit reply. A real person reads every one.');
      expect(body).toContain('The YourAIbrief team');
    }
  });

  it('links to the reader’s own preferences and offers the other length', () => {
    const links = (length: 'quick' | 'standard') =>
      hrefs(renderNewsletterEmail(twoStories, {
        baseUrl: 'https://brief.example', recipient: { email: 'sam.lee@example.com' }, length,
      }).html).filter((u) => u.pathname === '/preferences');
    expect(links('standard').map((u) => u.searchParams.get('offer'))).toEqual([null, 'quick']);
    expect(links('quick').map((u) => u.searchParams.get('offer'))).toEqual([null, 'deep']);
  });

  it('welcomes readers back after a pause, with a way to pause again', () => {
    const { html } = renderNewsletterEmail(twoStories, {
      baseUrl: 'https://brief.example', recipient: { email: 'sam.lee@example.com' }, welcomeBack: true,
    });
    expect(html).toContain('Welcome back');
    expect(hrefs(html).some((u) => u.pathname === '/preferences' && u.searchParams.get('offer') === 'pause')).toBe(true);
  });

  it('shows the issue number and includes a plain-text version with every link', () => {
    const { html, text } = renderTwo('Sam');
    expect(html).toContain('Issue #12');
    expect(text).toContain('Lead headline');
    expect(text).toContain('Second headline');
    expect(text.match(/\/api\/track\/click/g)).toHaveLength(2);
    expect(text).toContain('/unsubscribe');
  });

  it('puts signed 👍 and 👎 links under every story', () => {
    const votes = hrefs(renderTwo('Sam').html).filter((u) => u.pathname === '/feedback').map((u) => readVote(u.searchParams));
    expect(votes).toHaveLength(4);
    expect(votes).toContainEqual({ newsletterId: twoStories.id, url: twoStories.sections[0].articles[1].url, vote: 'down' });
    expect(votes).toContainEqual({ newsletterId: twoStories.id, url: twoStories.sections[0].articles[0].url, vote: 'up' });
  });

  it('asks whether to drop a topic the reader keeps marking as not theirs', () => {
    const { html, text } = renderNewsletterEmail(twoStories, {
      baseUrl: 'https://brief.example', recipient: { email: 'sam.lee@example.com' }, askToDrop: 'crypto',
    });
    expect(html).toContain('Drop Crypto &amp; Blockchain from your topics?');
    const yes = hrefs(html).find((u) => u.searchParams.get('offer') === 'drop')!;
    expect(yes.pathname).toBe('/preferences');
    expect(yes.searchParams.get('topic')).toBe('crypto');
    expect(text).toContain('Drop Crypto & Blockchain from your topics?');
    expect(renderTwo('Sam').html).not.toContain('from your topics?');
  });

  it('marks milestones with a banner, in both versions', () => {
    const at = (milestone: any, readSoFar?: { stories: number; topTopic: string | null }) =>
      renderNewsletterEmail(twoStories, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com' }, milestone, readSoFar });
    expect(at({ kind: 'first' }).html).toContain('Your very first brief');
    const tenth = at({ kind: 'issue', number: 10 }, { stories: 23, topTopic: 'research' });
    for (const body of [tenth.html, tenth.text]) expect(body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')).toContain('Issue #10! You’ve read 23 stories so far, mostly Research Breakthroughs.');
    expect(at({ kind: 'issue', number: 50 }, { stories: 0, topTopic: null }).html).not.toContain('read 0');
    expect(at({ kind: 'anniversary', years: 1 }).html).toContain('One year');
    expect(at({ kind: 'anniversary', years: 2 }).html).toContain('2 years');
    expect(renderTwo('Sam').html).not.toContain('🎯');
  });

  it('adds a bold "Why it matters" line where there is one, in both versions', () => {
    const issue = {
      ...twoStories,
      sections: [{ ...twoStories.sections[0], articles: [{ ...story('a', 'Lead headline'), whyItMatters: 'Cheaper chips & faster models.' }, story('b', 'Second headline')] }],
    };
    const { html, text } = renderNewsletterEmail(issue, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com' } });
    expect(html).toContain('Why it matters:</strong> Cheaper chips &amp; faster models.');
    expect(html.match(/Why it matters:/g)).toHaveLength(1);
    expect(text).toContain('Why it matters: Cheaper chips & faster models.');
  });

  it('leads with the most-covered story from the reader’s topics, and links the other outlets', () => {
    const covered = { ...story('b', 'Big news'), alsoCoveredBy: [{ source: 'Wired', url: 'https://wired.example/x' }, { source: 'The Verge', url: 'https://verge.example/y' }] };
    const extra = { ...story('c', 'Even bigger elsewhere'), alsoCoveredBy: [1, 2, 3].map((n) => ({ source: `S${n}`, url: `https://s${n}.example/` })) };
    const issue = {
      ...twoStories,
      sections: [
        { ...twoStories.sections[0], articles: [story('a', 'First in section'), covered] },
        { id: 'whats-popping', title: 'What’s Popping', description: '', category: 'misc', order: 1, articles: [extra] },
      ],
    };
    const { subject, html, text } = renderNewsletterEmail(issue, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com' } });
    expect(subject).toBe('Big news (+2 more)');
    const others = hrefs(html).filter((u) => u.pathname === '/api/track/click').map((u) => u.searchParams.get('url'));
    expect(others).toEqual(expect.arrayContaining(['https://wired.example/x', 'https://verge.example/y']));
    expect(html).toContain('Also covered by');
    expect(text).toContain('Also covered by Wired, The Verge');
  });
});


describe('extra boxes', () => {
  const quiz = {
    id: 'extras-1',
    title: 'Friday quiz',
    questions: [0, 1, 2].map((n) => ({ question: `Question ${n}?`, choices: ['Red', 'Green', 'Blue'], answer: 1, explanation: 'x', url: `https://n.test/${n}` })),
  };
  const withBoxes = (boxes: Parameters<typeof renderNewsletterEmail>[1]['boxes']) =>
    renderNewsletterEmail(issue, { baseUrl: 'https://brief.example', recipient: { email: 'alice@example.com' }, frequency: 'daily', boxes });

  it('shows the number, term and tool boxes with a link to their story, in both versions', () => {
    const { html, text } = withBoxes({
      number: { value: '$19 million', label: 'raised by an encryption startup', url: 'https://n.test/num' },
      term: { term: 'Open weights', explanation: 'The model files are public.', url: 'https://n.test/term' },
      tool: { name: 'Cursor 3', what: 'An AI code editor.', url: 'https://n.test/tool' },
    });
    for (const out of [html, text]) {
      expect(out).toMatch(/number of the day/i);
      expect(out).toContain('$19 million');
      expect(out).toMatch(/AI term of the week/i);
      expect(out).toContain('Open weights');
      expect(out).toMatch(/tool of the week/i);
      expect(out).toContain('Cursor 3');
    }
    const clicked = hrefs(html).filter((u) => u.pathname === '/api/track/click').map((u) => u.searchParams.get('url'));
    expect(clicked).toEqual(expect.arrayContaining(['https://n.test/num', 'https://n.test/term', 'https://n.test/tool']));
  });

  it('lists the quiz questions with a signed link for every answer, in both versions', () => {
    const { html, text } = withBoxes({ quiz });
    const answers = hrefs(html).filter((u) => u.pathname === '/quiz').map((u) => readQuiz(u.searchParams));
    expect(answers).toHaveLength(9);
    expect(answers[4]).toEqual({ newsletterId: 'issue-1', extrasId: 'extras-1', question: 1, choice: 1 });
    expect(html).toContain('Friday quiz');
    expect(text).toContain('Question 2?');
    expect(text).toContain('/quiz?');
  });

  it('shows no boxes when there are none', () => {
    expect(withBoxes(undefined).html).not.toMatch(/of the (day|week)|quiz/i);
  });
});

describe('view in browser', () => {
  it('links to this issue on the web at the top, in both versions', () => {
    const { html, text } = render();
    const view = hrefs(html).find((u) => u.pathname === '/issue/issue-1')!;
    expect(verifyView('issue-1', view.searchParams.get('sig'))).toBe(true);
    expect(html.indexOf('View in browser')).toBeLessThan(html.indexOf('Alice'));
    expect(text.split('\n').slice(0, 3).join('\n')).toContain('/issue/issue-1');
  });
});
