import type { Milestone } from './lifecycle';
import type { Figure, QuizQuestion, Term } from './extras';
import type { NewsletterArticle, NewsletterSection } from '@/types';
import { isKnownTimezone } from './subscribeInput';
import { buildClickUrl, buildOneClickUnsubscribeUrl, buildPreferencesUrl, buildQuizUrl, buildUnsubscribeUrl, buildViewUrl, buildVoteUrl } from './signedLinks';
import type { Length } from './readerPrefs';
import { BIG_ONE, BUBBLE, LIGHTNING, STORY_SECTIONS, STORY_TOPICS, TRY_THIS, isNews, topicLabel } from './taxonomy';
import { BRAND_NAME, C, FONT, emailShell, escapeHtml } from './emailLayout';

export { escapeHtml };

export interface IssueForEmail {
  id: string;
  title: string;
  summary?: string | null;
  sections: NewsletterSection[];
}

export interface EmailRecipient {
  email: string;
  name?: string | null;
}

// The extra boxes chosen for this issue (see extras.ts for who gets which).
export interface IssueBoxes {
  number?: Figure & { url: string };
  term?: Term;
  quiz?: { id: string; title: string; questions: QuizQuestion[] };
}

// A one-tap change the brief suggests from the reader's votes and clicks. The
// link opens their preferences to confirm it; nothing changes from the email.
export type IssueOffer = { kind: 'less'; topic: string } | { kind: 'builder' };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}


const STORY_TOPIC_BY_ID = new Map<string, { emoji: string; label: string }>(STORY_TOPICS.map((t) => [t.id, t]));

const SECTION_EMOJI: Record<string, string> = {
  [BIG_ONE]: '⭐',
  ...Object.fromEntries(STORY_SECTIONS.map((s) => [s.id, s.emoji])),
  [LIGHTNING]: '⚡',
  [BUBBLE]: '🔭',
  [TRY_THIS]: '🎁',
  // Sections of issues sent before the fixed sections.
  'ai-news': '📰',
  startups: '🚀',
  crypto: '🪙',
  fintech: '💸',
  edtech: '🎓',
  autonomous: '🤖',
  healthtech: '🧬',
  policy: '⚖️',
  research: '🔬',
  opinion: '💬',
  'whats-popping': '🍿',
};

const SIGN_OFFS = [
  'That’s the brief. Go build something cool.',
  'That’s a wrap. You’re now more caught up on AI than most of the internet.',
  'That’s all for now. The models keep training; you can go stretch.',
  'Done! Now go casually drop one of these at lunch.',
  'That’s the brief. Close the tab, hydrate, and have a great one.',
];

const PERIOD: Record<string, { noun: string; next: string; unit: string }> = {
  daily: { noun: 'today', next: 'See you tomorrow', unit: 'day' },
  weekly: { noun: 'this week', next: 'See you next week', unit: 'week' },
  monthly: { noun: 'this month', next: 'See you next month', unit: 'month' },
};

// Lengths are stored by their old ids; readers see Skim, Read and Dive.
const LENGTH_EMOJI: Record<Length, string> = { quick: '⚡', standard: '☕', deep: '📚' };
const LENGTH_NAMES: Record<Length, string> = { quick: 'Skim ⚡', standard: 'Read ☕', deep: 'Dive 📚' };
const VOTES_LINE = 'Your brief learns from 👍 More and 👎 Less, and from what you read.';

const CHOICE_LETTERS = ['A', 'B', 'C'];

const WORDS_PER_MINUTE = 230;
export const REPLY_LINE = 'Hit reply. A real person reads every one.';
export const SIGNATURE = `The ${BRAND_NAME} team`;

function hourIn(date: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(date));
}

function greeting(date: Date, timeZone: string, name?: string | null): string {
  const h = hourIn(date, timeZone);
  const [word, emoji] = h < 5 ? ['Hey there', '🌙'] : h < 12 ? ['Good morning', '☀️'] : h < 18 ? ['Good afternoon', '👋'] : ['Good evening', '🌆'];
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${word}, ${first} ${emoji}` : `${word} ${emoji}`;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function dayOfYear(date: Date): number {
  return Math.floor((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86_400_000);
}

export function renderNewsletterEmail(
  issue: IssueForEmail,
  opts: {
    baseUrl: string;
    recipient: EmailRecipient;
    frequency?: string;
    date?: Date;
    timeZone?: string;
    issueNumber?: number;
    length?: Length;
    welcomeBack?: boolean; // first issue after a pause ended
    milestone?: Milestone | null;
    readSoFar?: { stories: number; topTopic: string | null }; // for the #10/#50/#100 banners
    boxes?: IssueBoxes;
    offer?: IssueOffer | null;
  }
): RenderedEmail {
  const { baseUrl, recipient } = opts;
  const date = opts.date ?? new Date();
  // Dates read as the subscriber's own calendar day; the server runs in UTC.
  const timeZone = opts.timeZone && isKnownTimezone(opts.timeZone) ? opts.timeZone : 'UTC';
  const period = PERIOD[opts.frequency ?? 'daily'] ?? PERIOD.daily;
  const unsubscribeUrl = buildUnsubscribeUrl(baseUrl, recipient.email);
  const manageUrl = buildPreferencesUrl(baseUrl, recipient.email);
  const pauseUrl = buildPreferencesUrl(baseUrl, recipient.email, 'pause');
  const length = opts.length ?? 'standard';
  const lengthSwitch =
    length === 'quick'
      ? { url: buildPreferencesUrl(baseUrl, recipient.email, 'deep'), label: `Want more? Switch to ${LENGTH_NAMES.deep}` }
      : { url: buildPreferencesUrl(baseUrl, recipient.email, 'quick'), label: `Too long? Switch to ${LENGTH_NAMES.quick}` };
  const openPixel = new URL('/api/track/open', baseUrl);
  openPixel.searchParams.set('nId', issue.id);

  const sections = issue.sections.filter((s) => s.articles.length > 0);
  const all = sections.filter(isNews).flatMap((s) => s.articles);
  // The Big One, as planIssue chose it. Issues from before it existed lead
  // with the story most outlets covered among the reader's topics.
  const bigOne = sections.find((s) => s.id === BIG_ONE);
  const coverage = (a: NewsletterArticle) => a.alsoCoveredBy?.length ?? 0;
  // Never a one-liner or the tool, which aren't written up as full stories.
  const ownTopics = sections.filter((s) => isNews(s) && s.id !== LIGHTNING && s.category !== 'misc').flatMap((s) => s.articles);
  const lead =
    bigOne?.articles[0] ??
    (ownTopics.length ? ownTopics : all).reduce<NewsletterArticle | undefined>((best, a) => (!best || coverage(a) > coverage(best) ? a : best), undefined);
  const leadLabel = bigOne ? `⭐ ${bigOne.title}` : '🏆 Top story';
  const count = all.length;
  const words = all.reduce((n, a) => n + [a.title, a.summary, a.whyItMatters, a.otherSide].filter(Boolean).join(' ').split(/\s+/).length, 0);
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  const longDate = date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone });
  const signOff = SIGN_OFFS[dayOfYear(date) % SIGN_OFFS.length];
  const hello = greeting(date, timeZone, recipient.name);
  const storyWord = count === 1 ? 'story' : 'stories';

  const subject = lead
    ? count > 1
      ? `${truncate(lead.title, 80)} (+${count - 1} more)`
      : truncate(lead.title, 90)
    : `${issue.title}: ${longDate}`;
  const preheader = all.length > 1
    ? `Also: ${all.filter((a) => a !== lead).slice(0, 2).map((a) => truncate(a.title, 60)).join(' · ')}`
    : `${count} ${storyWord}, ${minutes}-min read`;

  const clickUrl = (a: NewsletterArticle) => buildClickUrl(baseUrl, issue.id, a.url);
  const why = (a: NewsletterArticle, size: number) =>
    a.whyItMatters
      ? `<p style="margin:8px 0 0;font-family:${FONT};font-size:${size}px;line-height:1.55;color:${C.body};"><strong style="color:${C.ink};">Why it matters:</strong> ${escapeHtml(a.whyItMatters)}</p>`
      : '';
  const opinionTag = (a: NewsletterArticle) =>
    a.opinion ? `<span style="display:inline-block;margin:0 6px 4px 0;padding:1px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-family:${FONT};font-size:12px;font-weight:700;vertical-align:middle;">💬 Opinion</span>` : '';
  const otherSide = (a: NewsletterArticle, size: number) =>
    a.otherSide
      ? `<p style="margin:8px 0 0;font-family:${FONT};font-size:${size}px;line-height:1.55;color:${C.body};"><strong style="color:${C.ink};">The other side:</strong> ${escapeHtml(a.otherSide)}</p>`
      : '';
  // Source, how many other outlets have it, and its topic.
  const metaText = (a: NewsletterArticle) => {
    const topic = a.topic ? STORY_TOPIC_BY_ID.get(a.topic) : undefined;
    const others = a.alsoCoveredBy?.length ?? 0;
    return [a.source, others ? `📰 +${others} outlet${others === 1 ? '' : 's'}` : null, topic ? `${topic.emoji} ${topic.label}` : null].filter(Boolean).join(' · ');
  };
  const meta = (a: NewsletterArticle) => escapeHtml(metaText(a));
  // Votes say what they do: a bare 👍 means nothing on a phone, where there is no hover text.
  const votes = (a: NewsletterArticle, short = false) =>
    `<a href="${escapeHtml(buildVoteUrl(baseUrl, issue.id, a.url, 'up'))}" style="color:${C.muted};text-decoration:none;">👍&nbsp;${short ? 'More' : 'More&nbsp;like&nbsp;this'}</a> &nbsp;·&nbsp; <a href="${escapeHtml(buildVoteUrl(baseUrl, issue.id, a.url, 'down'))}" style="color:${C.muted};text-decoration:none;">👎&nbsp;${short ? 'Less' : 'Less&nbsp;like&nbsp;this'}</a>`;

  // ---------- HTML ----------
  const kicker = [longDate, opts.issueNumber ? `Issue #${opts.issueNumber}` : null, `${LENGTH_EMOJI[length]} ${minutes} min read ${period.noun}`]
    .filter(Boolean)
    .join(' · ');
  const viewUrl = buildViewUrl(baseUrl, issue.id);
  const header = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="font-family:${FONT};font-size:20px;font-weight:800;letter-spacing:-0.5px;color:${C.sky};">${BRAND_NAME}</td>
    <td align="right" style="font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">${escapeHtml(kicker)}<br><a href="${escapeHtml(viewUrl)}" style="color:${C.muted};">View in browser</a></td>
  </tr></table>`;

  const lineup = sections
    .map((s) => `${SECTION_EMOJI[s.id] ?? '•'}&nbsp;${escapeHtml(s.title).replace(/ /g, '&nbsp;')}&nbsp;<span style="color:${C.faint};">(${s.articles.length})</span>`)
    .join('&nbsp;&nbsp; ');

  const offer = (() => {
    if (opts.offer?.kind === 'less') {
      const topic = topicLabel(opts.offer.topic);
      return {
        url: buildPreferencesUrl(baseUrl, recipient.email, 'less', opts.offer.topic),
        html: `🤔 You’ve said a few ${escapeHtml(topic)} stories aren’t your thing. <strong style="color:${C.ink};">Show fewer of them?</strong>`,
        action: 'Yes, show fewer →',
        text: `Show fewer ${topic} stories?`,
      };
    }
    if (opts.offer?.kind === 'builder') {
      return {
        url: buildPreferencesUrl(baseUrl, recipient.email, 'builder'),
        html: `🔧 You’ve been reading a lot of the technical stories. <strong style="color:${C.ink};">Want the builder version?</strong> You’d get Under the Hood and more technical “why it matters” lines.`,
        action: 'Yes, switch me →',
        text: 'Want the builder version?',
      };
    }
    return null;
  })();
  const offerHtml = offer
    ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
      <tr><td style="padding:12px 16px;background:${C.tint};border-radius:10px;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};">
        ${offer.html} <a href="${escapeHtml(offer.url)}" style="color:${C.brand};font-weight:700;">${offer.action}</a>
      </td></tr>
    </table>`
    : '';

  const welcomeBack = opts.welcomeBack
    ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
      <tr><td style="padding:12px 16px;background:${C.tint};border-radius:10px;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};">
        👋 <strong style="color:${C.ink};">Welcome back!</strong> Your brief is on again. Need another break? <a href="${escapeHtml(pauseUrl)}" style="color:${C.brand};font-weight:700;">Pause again</a>
      </td></tr>
    </table>`
    : '';

  const milestoneLine = (() => {
    const m = opts.milestone;
    if (!m) return null;
    if (m.kind === 'first') return { emoji: '🎉', bold: 'Your very first brief!', rest: 'Tap 👍 More or 👎 Less on any story and your brief learns what you like.' };
    if (m.kind === 'anniversary') {
      return { emoji: '🎂', bold: `${m.years === 1 ? 'One year' : `${m.years} years`} of ${BRAND_NAME} together!`, rest: 'Thanks for reading with us.' };
    }
    const read = opts.readSoFar;
    const topic = read?.topTopic ? topicLabel(read.topTopic) : null;
    const rest =
      read && read.stories > 0
        ? `You’ve read ${read.stories} ${read.stories === 1 ? 'story' : 'stories'} so far${topic ? `, mostly ${topic}` : ''}.`
        : 'Thanks for reading along.';
    return { emoji: '🎯', bold: `Issue #${m.number}!`, rest };
  })();
  const milestoneHtml = milestoneLine
    ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
      <tr><td style="padding:12px 16px;background:${C.tint};border-radius:10px;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};">
        ${milestoneLine.emoji} <strong style="color:${C.ink};">${escapeHtml(milestoneLine.bold)}</strong> ${escapeHtml(milestoneLine.rest)}
      </td></tr>
    </table>`
    : '';

  const intro = `
    <p style="margin:0 0 6px;font-family:${FONT};font-size:24px;font-weight:800;color:${C.ink};letter-spacing:-0.3px;">${escapeHtml(hello)}</p>
    <p style="margin:0 0 20px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};">
      ${count} ${storyWord} worth knowing ${period.noun}, and you’ll be through them in about ${minutes} minute${minutes === 1 ? '' : 's'}.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
      <tr><td style="padding:14px 16px;background:#f8fafc;border-radius:10px;font-family:${FONT};font-size:14px;line-height:1.9;color:${C.body};">
        <strong style="color:${C.ink};">In this issue:</strong>&nbsp; ${lineup}
      </td></tr>
    </table>`;

  const leadHtml = lead
    ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 32px;">
      <tr><td style="padding:22px 22px 20px;background:${C.tint};border-radius:14px;border:1px solid #dbeafe;">
        <p style="margin:0 0 8px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.brand};">${escapeHtml(leadLabel)}</p>
        ${lead.image ? `<img src="${escapeHtml(lead.image)}" width="556" alt="" style="display:block;width:100%;max-width:556px;height:auto;margin:0 0 14px;border:0;border-radius:10px;" />` : ''}
        ${opinionTag(lead)}<a href="${escapeHtml(clickUrl(lead))}" style="font-family:${FONT};font-size:22px;line-height:1.3;font-weight:800;color:${C.ink};text-decoration:none;">${escapeHtml(lead.title)}</a>
        ${lead.summary ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};">${escapeHtml(lead.summary)}</p>` : ''}
        ${why(lead, 16)}
        ${otherSide(lead, 16)}
        <p style="margin:14px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};">${meta(lead)}</p>
        <p style="margin:6px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};"><a href="${escapeHtml(clickUrl(lead))}" style="color:${C.brand};font-weight:700;text-decoration:none;">Read →</a> &nbsp;·&nbsp; ${votes(lead)}</p>
      </td></tr>
    </table>`
    : '';

  let n = 1; // the lead story is #1
  // A Lightning Round story: headline, the short why, source and votes, on one line.
  const oneLiner = (a: NewsletterArticle) => `
        <tr><td style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};">
          <a href="${escapeHtml(clickUrl(a))}" style="font-weight:700;color:${C.ink};text-decoration:none;">${escapeHtml(a.title)}</a>${a.whyItMatters ? ` — ${escapeHtml(a.whyItMatters)}` : ''}
          <span style="font-size:13px;color:${C.muted};">&nbsp;${escapeHtml(a.source)} &nbsp;·&nbsp; ${votes(a, true)}</span>
        </td></tr>`;

  // Try This: the tool, what it does, and where to try it.
  const toTry = (a: NewsletterArticle) => `
        <tr><td style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};">
          <strong style="color:${C.ink};">${escapeHtml(a.title)}:</strong> ${escapeHtml(a.summary)}
          <br><span style="font-size:13px;color:${C.muted};"><a href="${escapeHtml(clickUrl(a))}" style="color:${C.brand};font-weight:700;text-decoration:none;">Try it →</a> &nbsp;·&nbsp; ${votes(a, true)}</span>
        </td></tr>`;

  // A full story: numbered, with its summary, lines, source and votes.
  const card = (a: NewsletterArticle) => {
    n += 1;
    return `
        <tr>
          <td valign="top" width="34" style="padding:0 0 20px;font-family:${FONT};font-size:15px;font-weight:800;color:${C.faint};">${String(n).padStart(2, '0')}</td>
          <td valign="top" style="padding:0 0 20px;">
            ${opinionTag(a)}<a href="${escapeHtml(clickUrl(a))}" style="font-family:${FONT};font-size:17px;line-height:1.4;font-weight:700;color:${C.ink};text-decoration:none;">${escapeHtml(a.title)}</a>
            ${a.summary ? `<p style="margin:6px 0 0;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};">${escapeHtml(a.summary)}</p>` : ''}
            ${why(a, 15)}
            ${otherSide(a, 15)}
            <p style="margin:6px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};">${meta(a)}</p>
            <p style="margin:4px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};"><a href="${escapeHtml(clickUrl(a))}" style="color:${C.brand};font-weight:600;text-decoration:none;">Read →</a> &nbsp;·&nbsp; ${votes(a)}</p>
          </td>
        </tr>`;
  };

  let t = 1;
  const textStory = (a: NewsletterArticle) =>
    [
      `${String(t++).padStart(2, '0')}. ${a.opinion ? '💬 Opinion: ' : ''}${a.title}`,
      a.summary ? `    ${a.summary}` : null,
      a.whyItMatters ? `    Why it matters: ${a.whyItMatters}` : null,
      a.otherSide ? `    The other side: ${a.otherSide}` : null,
      `    ${metaText(a)}`,
      `    ${clickUrl(a)}`,
    ]
      .filter(Boolean)
      .join('\n');
  const textOneLiner = (a: NewsletterArticle) =>
    `• ${a.title}${a.whyItMatters ? ` — ${a.whyItMatters}` : ''} (${a.source})\n  ${clickUrl(a)}`;

  // How each kind of section draws a story, in HTML and in plain text.
  const LAYOUT: Record<'card' | 'line' | 'tool', { html: (a: NewsletterArticle) => string; text: (a: NewsletterArticle) => string; gap: string }> = {
    card: { html: card, text: textStory, gap: '\n\n' },
    line: { html: oneLiner, text: textOneLiner, gap: '\n' },
    tool: { html: toTry, text: (a) => `${a.title}: ${a.summary}\n${clickUrl(a)}`, gap: '\n' },
  };
  const layoutOf = (id: string) => (id === LIGHTNING ? 'line' : id === TRY_THIS ? 'tool' : 'card');

  const sectionsHtml = sections
    .map((section) => {
      const rest = section.articles.filter((a) => a !== lead);
      if (rest.length === 0) return '';
      const layout = LAYOUT[layoutOf(section.id)];
      const items = rest.map(layout.html).join('');
      return `
    <p style="margin:0 0 2px;font-family:${FONT};font-size:19px;font-weight:800;color:${C.ink};">${SECTION_EMOJI[section.id] ?? ''} ${escapeHtml(section.title)}</p>
    ${section.description ? `<p style="margin:0 0 16px;font-family:${FONT};font-size:14px;color:${C.muted};">${escapeHtml(section.description)}</p>` : '<div style="height:12px;"></div>'}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border-top:1px solid ${C.line};padding-top:16px;">${items}</table>`;
    })
    .join('');

  // ---------- Extra boxes ----------
  const boxes = opts.boxes ?? {};
  const box = (label: string, inner: string) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
      <tr><td style="padding:16px 18px;background:#f8fafc;border-radius:12px;font-family:${FONT};">
        <p style="margin:0 0 6px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.brand};">${label}</p>
        ${inner}
      </td></tr>
    </table>`;
  const readLink = (url: string) => `<a href="${escapeHtml(buildClickUrl(baseUrl, issue.id, url))}" style="color:${C.brand};font-weight:700;text-decoration:none;">Read →</a>`;
  const numberTitle = `Number of the ${period.unit}`;
  const numberHtml = boxes.number
    ? box(
        `🔢 ${numberTitle}`,
        `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};"><strong style="font-size:24px;color:${C.ink};">${escapeHtml(boxes.number.value)}</strong>&nbsp; ${escapeHtml(boxes.number.label)}. ${readLink(boxes.number.url)}</p>`
      )
    : '';
  const termHtml = boxes.term
    ? box(
        '📖 AI term of the week',
        `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};"><strong style="color:${C.ink};">${escapeHtml(boxes.term.term)}:</strong> ${escapeHtml(boxes.term.explanation)} ${readLink(boxes.term.url)}</p>`
      )
    : '';
  const quiz = boxes.quiz;
  const quizHtml = quiz
    ? box(
        `🧠 ${escapeHtml(quiz.title)}`,
        `<p style="margin:0 0 12px;font-family:${FONT};font-size:14px;color:${C.muted};">${quiz.questions.length} quick questions on this week’s news. Tap an answer to see if you’re right.</p>` +
          quiz.questions
            .map(
              (q, i) => `
        <p style="margin:0 0 6px;font-family:${FONT};font-size:15px;line-height:1.5;font-weight:700;color:${C.ink};">${i + 1}. ${escapeHtml(q.question)}</p>
        <p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.9;color:${C.body};">${q.choices
          .map(
            (c, j) =>
              `<a href="${escapeHtml(buildQuizUrl(baseUrl, issue.id, quiz.id, { question: i, choice: j }))}" style="color:${C.brand};font-weight:600;text-decoration:none;">${CHOICE_LETTERS[j]})&nbsp;${escapeHtml(c)}</a>`
          )
          .join('<br>')}</p>`
            )
            .join('')
      )
    : '';

  const forwardHref = `mailto:?subject=${encodeURIComponent(`Thought you'd like ${BRAND_NAME}`)}&body=${encodeURIComponent(
    `I read this AI brief and think you'd like it. It's free, and you pick the topics: ${baseUrl}`
  )}`;

  const outro = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;border-top:1px solid ${C.line};">
      <tr><td style="padding-top:24px;">
        <p style="margin:0 0 6px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.ink};font-weight:700;">${escapeHtml(signOff)}</p>
        <p style="margin:0 0 14px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};">Got a take on any of these? ${REPLY_LINE}</p>
        <p style="margin:0 0 20px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};">${period.next}. 👋<br><span style="color:${C.muted};">— ${SIGNATURE}</span></p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td style="padding:16px 18px;background:#f8fafc;border-radius:10px;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};">
            💌 <strong style="color:${C.ink};">Know someone who’d like this?</strong> <a href="${escapeHtml(forwardHref)}" style="color:${C.brand};font-weight:700;">Send them the brief</a>. It’s free, and they pick their own topics.
          </td></tr>
        </table>
      </td></tr>
    </table>`;

  const footer = `
    <p style="margin:0 0 10px;">${VOTES_LINE} <a href="${escapeHtml(manageUrl)}" style="color:${C.muted};font-weight:700;">Tune it anytime →</a></p>
    <p style="margin:0 0 6px;">You get this ${escapeHtml(opts.frequency ?? 'daily')} because you subscribed to ${BRAND_NAME}.</p>
    <p style="margin:0;"><a href="${escapeHtml(manageUrl)}" style="color:${C.muted};">⚙️ Manage preferences</a> &nbsp;·&nbsp; <a href="${escapeHtml(lengthSwitch.url)}" style="color:${C.muted};">${lengthSwitch.label}</a> &nbsp;·&nbsp; <a href="${escapeHtml(unsubscribeUrl)}" style="color:${C.muted};">Unsubscribe</a></p>
    <img src="${escapeHtml(openPixel.toString())}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px;" />`;

  const html = emailShell({
    title: subject,
    preheader,
    header,
    content: milestoneHtml + welcomeBack + offerHtml + intro + leadHtml + numberHtml + sectionsHtml + termHtml + quizHtml + outro,
    footer,
  });

  // ---------- Plain text ----------
  const text = [
    `${BRAND_NAME} · ${kicker}`,
    `View in browser: ${viewUrl}`,
    '',
    hello,
    ...(opts.welcomeBack ? [`Welcome back! Your brief is on again. Need another break? ${pauseUrl}`] : []),
    ...(milestoneLine ? [`${milestoneLine.bold} ${milestoneLine.rest}`] : []),
    ...(offer ? [`${offer.text} ${offer.url}`] : []),
    `${count} ${storyWord} worth knowing ${period.noun}.`,
    '',
    lead ? `${leadLabel.toUpperCase()}\n${textStory(lead)}` : '',
    ...(boxes.number ? [`\n${numberTitle.toUpperCase()}\n${boxes.number.value}: ${boxes.number.label}.\n${buildClickUrl(baseUrl, issue.id, boxes.number.url)}`] : []),
    ...sections.map((s) => {
      const rest = s.articles.filter((a) => a !== lead);
      const layout = LAYOUT[layoutOf(s.id)];
      const items = rest.map(layout.text).join(layout.gap);
      return rest.length ? `\n${SECTION_EMOJI[s.id] ? `${SECTION_EMOJI[s.id]} ` : ''}${s.title.toUpperCase()}\n${items}` : '';
    }),
    ...(boxes.term ? [`\nAI TERM OF THE WEEK\n${boxes.term.term}: ${boxes.term.explanation}\n${buildClickUrl(baseUrl, issue.id, boxes.term.url)}`] : []),
    ...(quiz
      ? [
          `\n${quiz.title.toUpperCase()}`,
          ...quiz.questions.map(
            (q, i) =>
              `${i + 1}. ${q.question}\n${q.choices.map((c, j) => `    ${CHOICE_LETTERS[j]}) ${c}: ${buildQuizUrl(baseUrl, issue.id, quiz.id, { question: i, choice: j })}`).join('\n')}`
          ),
        ]
      : []),
    '',
    signOff,
    `Got a take on any of these? ${REPLY_LINE}`,
    `${period.next}.`,
    `— ${SIGNATURE}`,
    '',
    '---',
    `${VOTES_LINE} Tune it anytime: ${manageUrl}`,
    `Manage preferences: ${manageUrl}`,
    `${lengthSwitch.label}: ${lengthSwitch.url}`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${buildOneClickUnsubscribeUrl(baseUrl, recipient.email)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
