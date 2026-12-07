import type { NewsletterSection } from '@/types';
import { isKnownTimezone } from './subscribeInput';
import { buildClickUrl, buildOneClickUnsubscribeUrl, buildUnsubscribeUrl } from './signedLinks';
import { TOPICS } from './topics';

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

export interface RenderedEmail {
  subject: string;
  html: string;
  headers: Record<string, string>;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

export function renderNewsletterEmail(
  issue: IssueForEmail,
  opts: { baseUrl: string; recipient: EmailRecipient; frequency?: string; interests?: string[]; date?: Date; timeZone?: string }
): RenderedEmail {
  const { baseUrl, recipient } = opts;
  const date = opts.date ?? new Date();
  // Dates read as the subscriber's own calendar day; the server runs in UTC.
  const timeZone = opts.timeZone && isKnownTimezone(opts.timeZone) ? opts.timeZone : 'UTC';
  const greetingName = recipient.name || recipient.email.split('@')[0];
  const unsubscribeUrl = buildUnsubscribeUrl(baseUrl, recipient.email);
  const openPixel = new URL('/api/track/open', baseUrl);
  openPixel.searchParams.set('nId', issue.id);

  const interests = (opts.interests ?? []).map((id) => TOPIC_LABELS[id] ?? id);

  const sections = issue.sections
    .map((section) => {
      const articles = section.articles
        .map(
          (article) => `
          <div class="article">
            <div class="article-title">
              <a href="${escapeHtml(buildClickUrl(baseUrl, issue.id, article.url))}" style="color: #2563eb; text-decoration: none;">${escapeHtml(article.title)}</a>
            </div>
            <p class="article-summary">${escapeHtml(article.summary)}</p>
            <div class="article-meta">${escapeHtml(article.source)} • ${escapeHtml(new Date(article.publishedAt).toLocaleDateString('en-US', { timeZone }))}</div>
          </div>`
        )
        .join('');
      return `
        <div class="section">
          <div class="section-title">${escapeHtml(section.title)}</div>
          ${section.description ? `<div class="section-description">${escapeHtml(section.description)}</div>` : ''}
          ${articles}
        </div>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(issue.title)}</title>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #374151; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { text-align: center; margin-bottom: 20px; }
    .header p { color: #6b7280; margin: 6px 0 0; }
    .greeting { margin-bottom: 20px; }
    .interests { font-size: 13px; color: #6b7280; margin: 8px 0 24px; }
    .interests span { display: inline-block; background: #eff6ff; color: #2563eb; padding: 3px 10px; border-radius: 999px; margin: 2px 4px 2px 0; font-size: 12px; }
    .section { margin-bottom: 30px; }
    .section-title { font-size: 22px; font-weight: bold; margin-bottom: 4px; color: #1f2937; }
    .section-description { color: #6b7280; font-size: 14px; margin-bottom: 15px; }
    .article { margin-bottom: 16px; padding: 15px; border-left: 4px solid #2563eb; background: #f8fafc; border-radius: 0 8px 8px 0; }
    .article-title { font-size: 17px; font-weight: bold; margin-bottom: 8px; }
    .article-summary { color: #6b7280; margin-bottom: 8px; font-size: 14px; }
    .article-meta { font-size: 12px; color: #9ca3af; }
    .footer { text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb; color: #9ca3af; font-size: 12px; }
    .footer a { color: #6b7280; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h2 style="color: #0284c7; margin: 0; letter-spacing: -0.5px;">YourAIbrief</h2>
      <p>${escapeHtml(issue.title)}</p>
    </div>
    <div class="greeting">
      <p>Hi ${escapeHtml(greetingName)},</p>
      ${issue.summary ? `<p>${escapeHtml(issue.summary)}</p>` : ''}
    </div>
    ${
      interests.length > 0
        ? `<div class="interests">Curated for your interests: ${interests.map((i) => `<span>${escapeHtml(i)}</span>`).join('')}</div>`
        : ''
    }
    ${sections}
    <div class="footer">
      <p>You're receiving this because you subscribed to YourAIbrief for ${escapeHtml(opts.frequency ?? 'daily')} delivery.</p>
      <p><a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>
    </div>
  </div>
  <img src="${escapeHtml(openPixel.toString())}" width="1" height="1" alt="" style="display:none" />
</body>
</html>`;

  return {
    subject: `${issue.title} - ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone })}`,
    html,
    headers: {
      'List-Unsubscribe': `<${buildOneClickUnsubscribeUrl(baseUrl, recipient.email)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
