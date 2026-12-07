import { Resend } from 'resend';
import type { RenderedEmail } from './newsletterEmail';
import { BRAND_NAME, C, FONT, button, card, chip, emailShell, escapeHtml, h1, link, p, small } from './emailLayout';
import { TOPICS } from './topics';

export interface SignupDetails {
  interests: string[];
  frequency: string;
  preferredSendTime: string;
  dayOfWeek?: string;
  dayOfMonth?: number;
  timezone?: string;
}

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// "Every Monday at 8:00 AM (New York time)"
export function describeSchedule(d: SignupDetails): string {
  const at = `at ${clock(d.preferredSendTime)}`;
  const when =
    d.frequency === 'weekly'
      ? `Every ${d.dayOfWeek ?? 'Monday'} ${at}`
      : d.frequency === 'monthly'
        ? `On the ${ordinal(d.dayOfMonth ?? 1)} of each month ${at}`
        : `Every day ${at}`;
  const zone = d.timezone && d.timezone !== 'UTC' ? `${d.timezone.split('/').pop()!.replace(/_/g, ' ')} time` : 'UTC';
  return `${when} (${zone})`;
}

export class SimpleEmailService {
  private apiKey: string;
  private fromEmail: string; // the newsletter
  private accountFromEmail: string; // sign-in, confirmation and other account emails
  private replyTo: string | undefined; // an inbox someone reads
  private fromName: string;
  private baseUrl: string;
  private resend: Resend | null;

  constructor() {
    this.apiKey = process.env.RESEND_API_KEY || '';
    this.fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    this.accountFromEmail = process.env.RESEND_ACCOUNT_FROM_EMAIL || this.fromEmail;
    this.replyTo = process.env.RESEND_REPLY_TO || undefined;
    this.fromName = process.env.RESEND_FROM_NAME || BRAND_NAME;
    this.baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    this.resend = this.apiKey ? new Resend(this.apiKey) : null;
  }

  // The address briefs come from, for asking readers to add it to their contacts.
  get newsletterAddress(): string {
    return this.fromEmail;
  }

  private from(kind: 'newsletter' | 'account'): string {
    return `${this.fromName} <${kind === 'newsletter' ? this.fromEmail : this.accountFromEmail}>`;
  }

  private url(path: string): string {
    return new URL(path, this.baseUrl).toString();
  }

  private validateConfiguration(): { valid: boolean; error?: string } {
    if (!this.apiKey || !this.resend) {
      return { valid: false, error: 'Resend API key not configured' };
    }

    if (!this.fromEmail || !this.fromName) {
      return { valid: false, error: 'From email or name not configured' };
    }

    return { valid: true };
  }

  private async send(msg: {
    kind: 'newsletter' | 'account';
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
    headers?: Record<string, string>;
  }): Promise<void> {
    if (!this.resend) {
      throw new Error('Resend API key not configured');
    }
    const { error } = await this.resend.emails.send({
      from: this.from(msg.kind),
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      replyTo: msg.replyTo ?? this.replyTo,
      headers: msg.headers,
    });
    if (error) {
      throw error;
    }
  }

  // Sends one rendered newsletter. Throws on failure so the caller can record it.
  async sendNewsletter(to: string, email: RenderedEmail): Promise<void> {
    await this.send({ kind: 'newsletter', to, subject: email.subject, html: email.html, text: email.text, headers: email.headers });
  }

  // Double opt-in: nothing is delivered until verifyLink is clicked.
  async sendWelcomeEmail(email: string, name: string | undefined, verifyLink: string, details: SignupDetails): Promise<boolean> {
    try {
      if (!this.apiKey) {
        console.error('[SimpleEmail] No Resend API key, cannot send welcome email');
        return false;
      }

      const first = name?.trim().split(/\s+/)[0];
      const schedule = describeSchedule(details);
      const topics = details.interests.map((id) => TOPIC_LABELS[id] ?? id);
      const signInUrl = this.url('/auth/signin');

      const subject = first ? `${first}, one tap to confirm your AI brief` : 'One tap to confirm your AI brief';
      const preheader = `Confirm your email and your first brief arrives on schedule: ${schedule.toLowerCase()}.`;

      const promises = [
        ['🎯', 'Only what you picked', 'Your topics first, plus a few must-reads from across AI.'],
        ['⏱️', 'Quick to read', 'Most briefs take just a few minutes.'],
        ['🔗', 'Straight to the source', 'Every story links to the original reporting.'],
      ]
        .map(
          ([emoji, title, body]) => `<tr>
            <td valign="top" width="34" style="padding:0 0 14px;font-size:20px;">${emoji}</td>
            <td valign="top" style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.5;color:${C.body};"><strong style="color:${C.ink};">${title}.</strong> ${body}</td>
          </tr>`
        )
        .join('');

      const html = emailShell({
        title: subject,
        preheader,
        content: `
          ${h1(`You’re one tap away${first ? `, ${escapeHtml(first)}` : ''} 👆`)}
          ${p('Thanks for signing up! Confirm it’s really you and we’ll start sending the AI news worth knowing, in a brief you can read over coffee.')}
          ${button(verifyLink, 'Yes, send me the brief')}
          ${small(`This button works for 15 minutes. If it has expired, ${link(signInUrl, 'sign in')} with this address and that confirms you too.`, 'text-align:center;margin-bottom:28px;')}
          ${card(`
            <p style="margin:0 0 12px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.muted};">Here’s what you signed up for</p>
            <p style="margin:0 0 6px;font-family:${FONT};font-size:14px;color:${C.muted};">Topics</p>
            <div style="margin:0 0 12px;">${topics.length > 0 ? topics.map(chip).join('') : chip('Top AI stories')}</div>
            <p style="margin:0 0 4px;font-family:${FONT};font-size:14px;color:${C.muted};">Delivery</p>
            <p style="margin:0 0 12px;font-family:${FONT};font-size:15px;font-weight:700;color:${C.ink};">📬 ${escapeHtml(schedule)}</p>
            <p style="margin:0;font-family:${FONT};font-size:13px;color:${C.muted};">You can change any of this later from your dashboard.</p>
          `)}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${promises}</table>
        `,
        footer: `<p style="margin:0;">Didn’t sign up? Just ignore this email. We won’t send you anything unless you confirm.</p>`,
      });

      const text = [
        `You're one tap away${first ? `, ${first}` : ''}!`,
        '',
        'Confirm your email to start getting your AI brief:',
        verifyLink,
        `(Works for 15 minutes. Expired? Sign in at ${signInUrl} with this address and that confirms you too.)`,
        '',
        "HERE'S WHAT YOU SIGNED UP FOR",
        `Topics: ${topics.length > 0 ? topics.join(', ') : 'Top AI stories'}`,
        `Delivery: ${schedule}`,
        'You can change any of this later from your dashboard.',
        '',
        "Didn't sign up? Just ignore this email. We won't send you anything unless you confirm.",
      ].join('\n');

      await this.send({ kind: 'account', to: email, subject, html, text });
      console.log(`[SimpleEmail] Welcome email sent to ${email}`);
      return true;
    } catch (error) {
      console.error('[SimpleEmail] Error sending welcome email:', error);
      return false;
    }
  }

  public async sendSignInEmail(toEmail: string, link: string, name?: string): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send sign-in email: ${config.error}`);
      return false;
    }

    try {
      const first = name?.trim().split(/\s+/)[0];
      const subject = `Your sign-in link for ${BRAND_NAME}`;
      const html = emailShell({
        title: subject,
        preheader: 'Tap to sign in. The link works for 15 minutes.',
        content: `
          ${h1(`Welcome back${first ? `, ${escapeHtml(first)}` : ''} 👋`)}
          ${p('Tap the button and you’re in. No password needed.')}
          ${button(link, `Sign in to ${BRAND_NAME}`)}
          ${small('This link works once and expires in 15 minutes.', 'text-align:center;')}
        `,
        footer: `<p style="margin:0;">Didn’t ask to sign in? You can ignore this email. Nobody can get in without this link.</p>`,
      });
      const text = [
        `Welcome back${first ? `, ${first}` : ''}!`,
        '',
        `Sign in to ${BRAND_NAME}:`,
        link,
        '',
        'This link works once and expires in 15 minutes.',
        "Didn't ask to sign in? You can ignore this email.",
      ].join('\n');

      await this.send({ kind: 'account', to: toEmail, subject, html, text });
      console.log(`[SimpleEmailService] Sign-in email sent to ${toEmail}`);
      return true;
    } catch (error: any) {
      console.error(`[SimpleEmailService] Error sending sign-in email to ${toEmail}:`, error);
      return false;
    }
  }

  public async sendUnsubscribeConfirmation(toEmail: string, userName: string = ''): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send unsubscribe confirmation: ${config.error}`);
      return false;
    }

    try {
      const first = userName.trim().split(/\s+/)[0];
      const subject = 'You’re unsubscribed. No hard feelings 👋';
      const html = emailShell({
        title: subject,
        preheader: 'This is the last brief-related email you’ll get from us.',
        content: `
          ${h1(`You’re off the list${first ? `, ${escapeHtml(first)}` : ''}`)}
          ${p('Done. We won’t send you any more briefs, and this is the last email about it.')}
          ${p('Thanks for reading with us. We hope a story or two was worth it.')}
          ${card(`
            <p style="margin:0 0 6px;font-family:${FONT};font-size:15px;font-weight:700;color:${C.ink};">Was it just too much email?</p>
            <p style="margin:0;font-family:${FONT};font-size:15px;line-height:1.55;color:${C.body};">You can come back on a <strong>weekly</strong> or <strong>monthly</strong> schedule instead, with only the topics you care about.</p>
          `)}
          ${button(this.baseUrl, 'Come back on my terms')}
        `,
        footer: `<p style="margin:0;">Questions? ${link(this.url('/contact'), 'Get in touch', C.muted)}.</p>`,
      });
      const text = [
        `You're off the list${first ? `, ${first}` : ''}.`,
        '',
        "Done. We won't send you any more briefs, and this is the last email about it.",
        'Thanks for reading with us.',
        '',
        'Was it just too much email? You can come back on a weekly or monthly schedule instead:',
        this.baseUrl,
      ].join('\n');

      await this.send({ kind: 'account', to: toEmail, subject, html, text });
      console.log(`[SimpleEmailService] Unsubscribe confirmation email sent to ${toEmail}`);
      return true;
    } catch (error: any) {
      console.error(`[SimpleEmailService] Error sending unsubscribe confirmation to ${toEmail}:`, error);
      return false;
    }
  }

  // A note to whoever runs the site, such as a news source that has stopped working.
  // Throws on failure.
  public async sendAdminNotice(subject: string, lines: string[]): Promise<void> {
    await this.send({
      kind: 'account',
      to: this.replyTo ?? this.accountFromEmail,
      subject,
      html: emailShell({
        title: subject,
        preheader: lines[0] ?? subject,
        content: `${h1(escapeHtml(subject))}${lines.map((line) => p(escapeHtml(line))).join('')}`,
      }),
      text: [subject, '', ...lines].join('\n'),
    });
  }

  public async sendContactFormNotification(
    contactEmail: string,
    contactName: string,
    subject: string,
    message: string
  ): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send contact form notification: ${config.error}`);
      return false;
    }

    try {
      const first = contactName.trim().split(/\s+/)[0];
      const quoted = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
        <tr><td style="padding:14px 16px;border-left:3px solid ${C.line};background:#f8fafc;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};white-space:pre-wrap;"><strong style="color:${C.ink};">${escapeHtml(subject)}</strong>\n${escapeHtml(message)}</td></tr>
      </table>`;

      await Promise.all([
        // Notification to admin (from address)
        this.send({
          kind: 'account',
          to: this.replyTo ?? this.accountFromEmail,
          replyTo: contactEmail,
          subject: `Contact form: ${subject}`,
          html: emailShell({
            title: `Contact form: ${subject}`,
            preheader: `${contactName}: ${message.slice(0, 100)}`,
            content: `
              ${h1('New message from the contact form')}
              ${p(`<strong>${escapeHtml(contactName)}</strong> (${escapeHtml(contactEmail)}) wrote:`)}
              ${quoted}
              ${small(`Reply to this email to answer ${escapeHtml(contactName)} directly.`)}
            `,
          }),
          text: `New contact form message\nFrom: ${contactName} <${contactEmail}>\nSubject: ${subject}\n\n${message}\n\nReply to this email to answer directly.`,
        }),
        // Confirmation to user
        this.send({
          kind: 'account',
          to: contactEmail,
          subject: 'Got your message 📨',
          html: emailShell({
            title: 'Got your message',
            preheader: 'A real person will read it and reply to this address.',
            content: `
              ${h1(`Thanks${first ? `, ${escapeHtml(first)}` : ''}! Message received.`)}
              ${p(`A real person will read it and reply to <strong>${escapeHtml(contactEmail)}</strong>. Here’s a copy for your records:`)}
              ${quoted}
            `,
          }),
          text: `Thanks${first ? `, ${first}` : ''}! Message received.\n\nA real person will read it and reply to ${contactEmail}. Here's a copy for your records:\n\n${subject}\n${message}`,
        }),
      ]);
      console.log(`[SimpleEmailService] Contact form notification sent for ${contactEmail}`);
      return true;
    } catch (error: any) {
      console.error(`[SimpleEmailService] Error sending contact form notification:`, error);
      return false;
    }
  }
}
