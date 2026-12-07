import type { EmailRecipient, RenderedEmail } from './newsletterEmail';
import type { ReaderRecap, StoryOfTheYear } from './recap';
import { buildOneClickUnsubscribeUrl, buildPreferencesUrl, buildRecapShareUrl, buildUnsubscribeUrl } from './signedLinks';
import { TOPICS } from './topics';
import { BRAND_NAME, C, FONT, button, emailShell, escapeHtml, p } from './emailLayout';

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

function stat(value: string, label: string): string {
  return `<td align="center" width="50%" style="padding:18px 8px;background:${C.tint};border-radius:12px;">
    <div style="font-family:${FONT};font-size:34px;font-weight:800;color:${C.brandDeep};letter-spacing:-1px;">${value}</div>
    <div style="font-family:${FONT};font-size:13px;color:${C.muted};margin-top:2px;">${label}</div>
  </td>`;
}

export function renderRecapEmail(
  recap: ReaderRecap,
  stories: StoryOfTheYear[],
  opts: { baseUrl: string; recipient: EmailRecipient }
): RenderedEmail {
  const { baseUrl, recipient } = opts;
  const first = recipient.name?.trim().split(/\s+/)[0];
  const topic = recap.topTopic ? TOPIC_LABELS[recap.topTopic] ?? recap.topTopic : null;
  const shareUrl = buildRecapShareUrl(baseUrl, recap);
  const unsubscribeUrl = buildUnsubscribeUrl(baseUrl, recipient.email);
  const manageUrl = buildPreferencesUrl(baseUrl, recipient.email);
  const briefs = recap.briefs.toLocaleString('en-US');
  const links = recap.linksOpened.toLocaleString('en-US');

  const subject = first ? `${first}, your ${recap.year} in AI 🎁` : `Your ${recap.year} in AI 🎁`;
  const preheader = `${briefs} briefs, about ${links} stories opened, and the year's biggest AI news.`;

  const storyRows = stories
    .map(
      (s, i) => `<tr>
        <td valign="top" width="34" style="padding:0 0 16px;font-family:${FONT};font-size:15px;font-weight:800;color:${C.faint};">${String(i + 1).padStart(2, '0')}</td>
        <td valign="top" style="padding:0 0 16px;">
          <a href="${escapeHtml(s.url)}" style="font-family:${FONT};font-size:16px;line-height:1.4;font-weight:700;color:${C.ink};text-decoration:none;">${escapeHtml(s.title)}</a>
          <p style="margin:4px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};">${escapeHtml(s.source)} · in ${s.briefs.toLocaleString('en-US')} briefs</p>
        </td>
      </tr>`
    )
    .join('');

  const html = emailShell({
    title: subject,
    preheader,
    content: `
      <p style="margin:0 0 6px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.brand};">🎁 Your year in AI</p>
      <h1 style="margin:0 0 14px;font-family:${FONT};font-size:28px;line-height:1.2;font-weight:800;color:${C.ink};letter-spacing:-0.5px;">${first ? `${escapeHtml(first)}, what` : 'What'} a year it’s been.</h1>
      ${p(`AI moved fast in ${recap.year}, and you kept up. Here’s your year with ${BRAND_NAME}.`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="8" border="0" style="margin:4px 0 12px;"><tr>
        ${stat(briefs, 'briefs in your inbox')}
        ${stat(`~${links}`, 'stories you opened')}
      </tr></table>
      ${topic ? p(`Your brief was mostly <strong style="color:${C.ink};">${escapeHtml(topic)}</strong>. You know your stuff.`, 'margin-top:12px;') : ''}
      <p style="margin:26px 0 12px;font-family:${FONT};font-size:19px;font-weight:800;color:${C.ink};">🏆 The stories that made the most briefs</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${storyRows}</table>
      ${button(shareUrl, 'Share my year')}
      ${p(`Thanks for reading with us this year. Here’s to an even wilder ${recap.year + 1}. 🥂`, 'margin-bottom:4px;')}
      <p style="margin:0;font-family:${FONT};font-size:15px;color:${C.muted};">— The ${BRAND_NAME} team</p>
    `,
    footer: `<p style="margin:0 0 6px;">“Stories you opened” counts links clicked in your briefs, so it may include a few repeat clicks.</p>
      <p style="margin:0;"><a href="${escapeHtml(manageUrl)}" style="color:${C.muted};">⚙️ Manage preferences</a> &nbsp;·&nbsp; <a href="${escapeHtml(unsubscribeUrl)}" style="color:${C.muted};">Unsubscribe</a></p>`,
  });

  const text = [
    `YOUR ${recap.year} IN AI`,
    '',
    `${first ? `${first}, what` : 'What'} a year it's been.`,
    `${briefs} briefs in your inbox, and about ${links} stories you opened.`,
    ...(topic ? [`Your brief was mostly ${topic}.`] : []),
    '',
    'THE STORIES THAT MADE THE MOST BRIEFS',
    ...stories.map((s, i) => `${i + 1}. ${s.title} (${s.source}, in ${s.briefs} briefs)\n   ${s.url}`),
    '',
    `Share your year: ${shareUrl}`,
    '',
    `Thanks for reading with us. Here's to ${recap.year + 1}.`,
    `— The ${BRAND_NAME} team`,
    '',
    `Manage preferences: ${manageUrl}`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n');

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
