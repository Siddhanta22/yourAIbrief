import type { EmailRecipient, RenderedEmail } from './newsletterEmail';
import { REPLY_LINE, SIGNATURE } from './newsletterEmail';
import { buildOneClickUnsubscribeUrl, buildPreferencesUrl, buildUnsubscribeUrl } from './signedLinks';
import { TOPICS } from './topics';
import { WINBACK_GRACE_DAYS } from './lifecycle';
import { BRAND_NAME, C, FONT, button, card, chip, emailShell, escapeHtml, h1, p } from './emailLayout';

// The emails around a reader's first days and quiet spells. Each one comes
// from the brief's own address, so replies and "add to contacts" land in one place.

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));
const label = (id: string) => TOPIC_LABELS[id] ?? id;

interface Base {
  baseUrl: string;
  recipient: EmailRecipient;
}

function firstName(recipient: EmailRecipient): string | undefined {
  return recipient.name?.trim().split(/\s+/)[0] || undefined;
}

function finish(base: Base, parts: { subject: string; preheader: string; content: string; text: string[] }): RenderedEmail {
  const manageUrl = buildPreferencesUrl(base.baseUrl, base.recipient.email);
  const unsubscribeUrl = buildUnsubscribeUrl(base.baseUrl, base.recipient.email);
  const html = emailShell({
    title: parts.subject,
    preheader: parts.preheader,
    content: `${parts.content}<p style="margin:8px 0 0;font-family:${FONT};font-size:15px;color:${C.muted};">— ${SIGNATURE}</p>`,
    footer: `<p style="margin:0;"><a href="${escapeHtml(manageUrl)}" style="color:${C.muted};">⚙️ Manage preferences</a> &nbsp;·&nbsp; <a href="${escapeHtml(unsubscribeUrl)}" style="color:${C.muted};">Unsubscribe</a></p>`,
  });
  const text = [...parts.text, '', `— ${SIGNATURE}`, '', '---', `Manage preferences: ${manageUrl}`, `Unsubscribe: ${unsubscribeUrl}`].join('\n');
  return {
    subject: parts.subject,
    html,
    text,
    headers: {
      'List-Unsubscribe': `<${buildOneClickUnsubscribeUrl(base.baseUrl, base.recipient.email)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

function when(date: Date, timeZone: string): string {
  const zone = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      return 'UTC';
    }
  })();
  const day = date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: zone });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone });
  return `${day} at ${time}`;
}

// Sent the moment a reader confirms their address.
export function renderYoureInEmail(
  opts: Base & { firstBriefAt: Date | null; timeZone: string; schedule: string; topics: string[]; fromAddress: string }
): RenderedEmail {
  const first = firstName(opts.recipient);
  const subject = first ? `${first}, you’re in 🎉` : 'You’re in 🎉';
  const landing = opts.firstBriefAt ? when(opts.firstBriefAt, opts.timeZone) : null;
  const topics = opts.topics.map(label);

  return finish(opts, {
    subject,
    preheader: landing ? `Your first brief lands ${landing}.` : 'Your first brief is on its way.',
    content: `
      ${h1(`You’re in${first ? `, ${escapeHtml(first)}` : ''}! 🎉`)}
      ${p(landing ? `Your first brief lands <strong style="color:${C.ink};">${escapeHtml(landing)}</strong>.` : 'Your first brief is on its way.')}
      ${card(`
        ${topics.length ? `<p style="margin:0 0 8px;font-family:${FONT};font-size:14px;font-weight:700;color:${C.ink};">Your topics</p><p style="margin:0 0 12px;">${topics.map(chip).join('')}</p>` : ''}
        <p style="margin:0;font-family:${FONT};font-size:14px;color:${C.body};">⏰ ${escapeHtml(opts.schedule)}</p>`)}
      ${p(`<strong style="color:${C.ink};">One small favour:</strong> add <strong style="color:${C.ink};">${escapeHtml(opts.fromAddress)}</strong> to your contacts so your brief never ends up in spam or Promotions.`)}
      ${p(`Questions, ideas, a story we missed? ${REPLY_LINE}`)}`,
    text: [
      `You're in${first ? `, ${first}` : ''}!`,
      '',
      landing ? `Your first brief lands ${landing}.` : 'Your first brief is on its way.',
      ...(topics.length ? [`Your topics: ${topics.join(', ')}`] : []),
      opts.schedule,
      '',
      `One small favour: add ${opts.fromAddress} to your contacts so your brief never ends up in spam or Promotions.`,
      `Questions, ideas, a story we missed? ${REPLY_LINE}`,
    ],
  });
}

// A week in: suggest topics the reader keeps clicking, and how to tune the rest.
export function renderTuneEmail(opts: Base & { suggestions: string[]; interests: string[] }): RenderedEmail {
  const first = firstName(opts.recipient);
  const manageUrl = buildPreferencesUrl(opts.baseUrl, opts.recipient.email);
  const adds = opts.suggestions.map((topic) => ({ topic: label(topic), url: buildPreferencesUrl(opts.baseUrl, opts.recipient.email, 'add', topic) }));
  const shareHref = `mailto:?subject=${encodeURIComponent(`Thought you'd like ${BRAND_NAME}`)}&body=${encodeURIComponent(
    `I've been reading this AI brief for a week and think you'd like it. It's free, and you pick the topics: ${opts.baseUrl}`
  )}`;
  const subject = `${first ? `${first}, a` : 'A'} week in: tune your brief 🎛️`;

  const addRows = adds
    .map(
      (a) => `<tr><td style="padding:10px 0;border-top:1px solid ${C.line};font-family:${FONT};font-size:15px;color:${C.ink};font-weight:700;">${escapeHtml(a.topic)}</td>
        <td align="right" style="padding:10px 0;border-top:1px solid ${C.line};"><a href="${escapeHtml(a.url)}" style="display:inline-block;padding:8px 16px;border-radius:8px;background:${C.brand};color:#ffffff;font-family:${FONT};font-size:14px;font-weight:700;text-decoration:none;">+ Add</a></td></tr>`
    )
    .join('');

  return finish(opts, {
    subject,
    preheader: adds.length ? `You keep reading ${adds.map((a) => a.topic).join(' and ')}. Want more of it?` : 'Make your brief fit you even better.',
    content: `
      ${h1('One week in! 🎛️')}
      ${p('You’ve had a week of briefs. Here’s how to make them fit you even better.')}
      ${
        adds.length
          ? `${p(`You keep clicking stories about these, but they aren’t in your topics yet:`)}
             <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">${addRows}</table>`
          : ''
      }
      ${p(`<strong style="color:${C.ink};">Too much, or not enough?</strong> Pick Quick ⚡ (about 2 minutes), Standard, or Deep 📚, change your topics, or move your delivery time.`)}
      ${button(manageUrl, 'Tune my brief')}
      ${p(`💌 Enjoying it? <a href="${escapeHtml(shareHref)}" style="color:${C.brand};font-weight:700;">Send it to a friend</a>. It’s free, and they pick their own topics.`)}
      ${p(`Anything we should do better? ${REPLY_LINE}`)}`,
    text: [
      'One week in!',
      '',
      ...(adds.length ? ['You keep clicking stories about these, but they aren’t in your topics yet:', ...adds.map((a) => `+ Add ${a.topic}: ${a.url}`), ''] : []),
      `Too much, or not enough? Change your length, topics or time: ${manageUrl}`,
      '',
      `Enjoying it? Tell a friend: ${opts.baseUrl}`,
      `Anything we should do better? ${REPLY_LINE}`,
    ],
  });
}

// After a long quiet spell: ask before we keep filling the inbox.
export function renderWinBackEmail(opts: Base & { frequency: string }): RenderedEmail {
  const first = firstName(opts.recipient);
  const stayUrl = buildPreferencesUrl(opts.baseUrl, opts.recipient.email, 'stay');
  const weeklyUrl = opts.frequency === 'daily' ? buildPreferencesUrl(opts.baseUrl, opts.recipient.email, 'weekly') : null;
  const subject = 'Still want your AI brief? 👋';
  const later = `If we don’t hear from you, we’ll pause your brief in ${WINBACK_GRACE_DAYS} days. No hard feelings, and you can turn it back on any time.`;

  return finish(opts, {
    subject,
    preheader: 'One tap to keep it coming. Otherwise we’ll pause it for you.',
    content: `
      ${h1(`${first ? `Hey ${escapeHtml(first)}, still` : 'Still'} with us? 👋`)}
      ${p('It looks like you haven’t opened your brief in a while. That’s fine! Inboxes get busy. We just don’t want to keep sending something you don’t read.')}
      ${button(stayUrl, 'Yes, keep it coming')}
      ${weeklyUrl ? p(`Too much? <a href="${escapeHtml(weeklyUrl)}" style="color:${C.brand};font-weight:700;">Switch to one brief a week</a> instead.`, 'text-align:center;') : ''}
      ${p(later)}`,
    text: [
      `${first ? `Hey ${first}, still` : 'Still'} with us?`,
      '',
      'It looks like you haven’t opened your brief in a while. We just don’t want to keep sending something you don’t read.',
      '',
      `Yes, keep it coming: ${stayUrl}`,
      ...(weeklyUrl ? [`Switch to one brief a week: ${weeklyUrl}`] : []),
      '',
      later,
    ],
  });
}
