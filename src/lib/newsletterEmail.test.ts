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
    const offers = (length: 'quick' | 'standard') => links(length).map((u) => u.searchParams.get('offer')).filter(Boolean);
    expect(links('standard').some((u) => !u.searchParams.get('offer'))).toBe(true);
    expect(offers('standard')).toEqual(['quick']);
    expect(offers('quick')).toEqual(['deep']);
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

  it('marks milestones with a banner, in both versions', () => {
    const at = (milestone: any, readSoFar?: { stories: number; topTopic: string | null }) =>
      renderNewsletterEmail(twoStories, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com' }, milestone, readSoFar });
    expect(at({ kind: 'first' }).html).toContain('Your very first brief');
    expect(plain(at({ kind: 'first' }).html)).toContain('Tap 👍 More or 👎 Less on any story and your brief learns what you like.');
    expect(plain(at({ kind: 'issue', number: 10 }, { stories: 4, topTopic: 'chips' }).html)).toContain('mostly Chips & Energy.');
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

});

// An issue as planIssue builds it: the fixed sections, in order.
const art = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Headline ${id}`, summary: `Summary ${id}.`, url: `https://news.example/${id}`, source: 'The Verge',
  publishedAt: new Date('2026-12-06T08:00:00Z'), tags: [], relevance: 1, category: 'ai-news', topic: 'chips', ...over,
});
const sec = (id: string, title: string, description: string, articles: ReturnType<typeof art>[]) => ({ id, title, description, category: id, order: 0, articles });
const skeleton = {
  id: 'issue-2',
  title: 'Your AI Brief',
  sections: [
    sec('big-one', 'Story of the Week', 'The story everyone will be talking about.', [art('lead', { image: 'https://img.example/lead.jpg' })]),
    sec('money', 'Follow the Money', 'Funding, deals, earnings and the business of AI.', [art('deal', { topic: 'business' })]),
  ],
};
const renderSkeleton = (over: Partial<Parameters<typeof renderNewsletterEmail>[1]> = {}, sections = skeleton.sections) =>
  renderNewsletterEmail({ ...skeleton, sections }, { baseUrl: 'https://brief.example', recipient: { email: 'sam@example.com' }, frequency: 'weekly', ...over });
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('the new email', () => {
  it('opens with The Big One under its period’s label, with its picture, and leads the subject with it', () => {
    const { subject, html, text } = renderSkeleton();
    expect(subject).toBe('Headline lead (+1 more)');
    expect(plain(html)).toContain('⭐ Story of the Week Headline lead');
    expect(html).toContain('src="https://img.example/lead.jpg"');
    expect(html.indexOf('Headline lead')).toBeLessThan(html.indexOf('Headline deal'));
    expect(text).toContain('⭐ STORY OF THE WEEK\n01. Headline lead');
  });

  it('with no Big One, never leads with a one-liner or the tool', () => {
    const covered = art('quick', { alsoCoveredBy: [{ source: 'Wired', url: 'https://w.example/1' }] });
    const { subject } = renderSkeleton({}, [
      sec('money', 'Follow the Money', '', [art('deal')]),
      sec('lightning', 'Lightning Round', '', [covered]),
      sec('try', 'Try This', '', [art('tool', { alsoCoveredBy: [{ source: 'FT', url: 'https://f.example/2' }] })]),
    ]);
    expect(subject).toBe('Headline deal (+1 more)');
  });

  it('heads each section with its emoji and plain description, and gives each story its card', () => {
    const deal = art('deal', { topic: 'business', alsoCoveredBy: [{ source: 'Wired', url: 'https://w.example/1' }, { source: 'FT', url: 'https://f.example/2' }] });
    const { html, text } = renderSkeleton({}, [skeleton.sections[0], sec('money', 'Follow the Money', 'Funding, deals, earnings and the business of AI.', [deal])]);
    expect(plain(html)).toContain('💰 Follow the Money Funding, deals, earnings and the business of AI.');
    expect(plain(html)).toContain('The Verge · 📰 +2 outlets · 💰 Business & Markets');
    expect(plain(html)).toContain('Read → · 👍 More like this · 👎 Less like this');
    expect(text).toContain('💰 FOLLOW THE MONEY');
    expect(text).toContain('The Verge · 📰 +2 outlets · 💰 Business & Markets');
  });

  it('tags opinion pieces and gives the other side where there is one, in both versions', () => {
    const take = art('take', { opinion: true, whyItMatters: 'Hype may be peaking.', otherSide: 'Revenue is still doubling.' });
    const { html, text } = renderSkeleton({}, [skeleton.sections[0], sec('money', 'Follow the Money', '', [take, art('news')])]);
    expect(plain(html)).toContain('💬 Opinion Headline take');
    expect(plain(html)).toContain('The other side: Revenue is still doubling.');
    expect(html.match(/💬 Opinion/g)).toHaveLength(1);
    expect(text).toContain('01. Headline lead');
    expect(text).toContain('02. 💬 Opinion: Headline take');
    expect(text).toContain('The other side: Revenue is still doubling.');
  });

  it('keeps the Lightning Round to one line a story, with the short vote labels', () => {
    const quick = art('quick', { whyItMatters: 'Cheaper inference for everyone.' });
    const { html, text } = renderSkeleton({}, [skeleton.sections[0], sec('lightning', 'Lightning Round', 'Everything else worth knowing, one line each.', [quick])]);
    expect(plain(html)).toContain('⚡ Lightning Round');
    expect(plain(html)).toContain('Headline quick — Cheaper inference for everyone. The Verge · 👍 More · 👎 Less');
    expect(html).not.toContain('Summary quick');
    expect(text).toContain('• Headline quick — Cheaper inference for everyone. (The Verge)');
    expect(text).not.toContain('Summary quick');
    expect(text.match(/\/api\/track\/click/g)).toHaveLength(2);
  });

  it('closes with Try This: the tool, what it does, and a link to try it', () => {
    const tool = art('tool', { title: 'Gemini Live', summary: 'Talk to Gemini about what your camera sees.', topic: 'everyday' });
    const { subject, html, text } = renderSkeleton({}, [skeleton.sections[0], sec('try', 'Try This', 'One thing to try today.', [tool])]);
    expect(subject).toBe('Headline lead'); // the tool is not a story
    expect(plain(html)).toContain('🎁 Try This One thing to try today.');
    expect(plain(html)).toContain('Gemini Live: Talk to Gemini about what your camera sees. Try it → · 👍 More · 👎 Less');
    expect(text).toContain('🎁 TRY THIS\nGemini Live: Talk to Gemini about what your camera sees.\n');
    const tried = hrefs(html).filter((u) => u.pathname === '/api/track/click').map((u) => u.searchParams.get('url'));
    expect(tried).toContain('https://news.example/tool');
  });

  it('shows the reading time with the length’s emoji, offers the other length by its new name, and explains the votes', () => {
    const at = (length: 'quick' | 'standard' | 'deep') => renderSkeleton({ length, frequency: 'daily' });
    expect(plain(at('standard').html)).toContain('☕ 1 min read today');
    expect(plain(at('quick').html)).toContain('⚡ 1 min read today');
    expect(plain(at('deep').html)).toContain('📚 1 min read today');
    expect(plain(renderSkeleton().html)).toContain('☕ 1 min read this week');
    // "Why it matters" and "the other side" are read too: 460 words of them alone make 2 minutes.
    const wordy = art('wordy', { whyItMatters: 'word '.repeat(230), otherSide: 'word '.repeat(230) });
    expect(plain(renderSkeleton({ frequency: 'daily' }, [skeleton.sections[0], sec('money', 'Follow the Money', '', [wordy])]).html)).toContain('☕ 2 min read today');
    expect(plain(at('standard').html)).toContain('Too long? Switch to Skim ⚡');
    expect(plain(at('quick').html)).toContain('Want more? Switch to Dive 📚');

    const { html, text } = at('standard');
    expect(plain(html)).toContain('Your brief learns from 👍 More and 👎 Less, and from what you read. Tune it anytime →');
    const tune = hrefs(html).filter((u) => u.pathname === '/preferences' && !u.searchParams.get('offer'));
    expect(tune.length).toBeGreaterThanOrEqual(1);
    expect(text).toContain('Your brief learns from 👍 More and 👎 Less, and from what you read. Tune it anytime: https://brief.example/preferences');
  });
});

describe('personal touches', () => {
  it('shows Outside Your Bubble as its own card, saying why it is there, in both versions', () => {
    const robot = art('robot', { topic: 'robots' });
    const bubble = sec('bubble', 'Outside Your Bubble', 'You set Robots & Physical AI to Less, but this one is worth a look.', [robot]);
    const { html, text } = renderSkeleton({}, [...skeleton.sections, bubble]);
    expect(plain(html)).toContain('🔭 Outside Your Bubble You set Robots & Physical AI to Less, but this one is worth a look.');
    expect(plain(html)).toContain('Headline robot');
    expect(plain(html)).toContain('👍 More like this');
    expect(text).toContain('🔭 OUTSIDE YOUR BUBBLE\n');
  });

  it('offers to show less of a topic the reader keeps marking "Not my topic", by a signed link, in both versions', () => {
    const { html, text } = renderSkeleton({ offer: { kind: 'less', topic: 'robots' } });
    expect(plain(html)).toContain('You’ve said a few Robots & Physical AI stories aren’t your thing. Show fewer of them? Yes, show fewer →');
    const link = hrefs(html).find((u) => u.searchParams.get('offer') === 'less')!;
    expect(link.pathname).toBe('/preferences');
    expect(link.searchParams.get('topic')).toBe('robots');
    expect(text).toContain('Show fewer Robots & Physical AI stories? https://brief.example/preferences?');
  });

  it('offers the builder version to a reader who keeps reading the technical stories', () => {
    const { html, text } = renderSkeleton({ offer: { kind: 'builder' } });
    expect(plain(html)).toContain('You’ve been reading a lot of the technical stories. Want the builder version? You’d get Under the Hood and more technical “why it matters” lines. Yes, switch me →');
    expect(hrefs(html).some((u) => u.pathname === '/preferences' && u.searchParams.get('offer') === 'builder')).toBe(true);
    expect(text).toContain('Want the builder version? https://brief.example/preferences?');
  });

  it('makes no offer when there is none', () => {
    const { html } = renderSkeleton();
    expect(hrefs(html).some((u) => ['less', 'builder'].includes(u.searchParams.get('offer') ?? ''))).toBe(false);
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

  it('shows the number and term boxes with a link to their story, in both versions', () => {
    const { html, text } = withBoxes({
      number: { value: '$19 million', label: 'raised by an encryption startup', url: 'https://n.test/num' },
      term: { term: 'Open weights', explanation: 'The model files are public.', url: 'https://n.test/term' },
    });
    for (const out of [html, text]) {
      expect(out).toMatch(/number of the day/i);
      expect(out).toContain('$19 million');
      expect(out).toMatch(/AI term of the week/i);
      expect(out).toContain('Open weights');
    }
    const clicked = hrefs(html).filter((u) => u.pathname === '/api/track/click').map((u) => u.searchParams.get('url'));
    expect(clicked).toEqual(expect.arrayContaining(['https://n.test/num', 'https://n.test/term']));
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
