import { Resend } from 'resend';
import type { RenderedEmail } from './newsletterEmail';
import { BRAND_NAME, C, FONT, button, card, chip, codeBox, emailShell, escapeHtml, formatCode, h1, link, p, small } from './emailLayout';
import { STORY_TOPICS, sectionGuide, topicLabel } from './taxonomy';
import { LEVEL_NAMES, type Level } from './readerPrefs';
import { describeSchedule, type Schedule } from './readerSummary';

export { describeSchedule };

export interface SignupDetails {
  level: Level;
  topics: string[]; // turned up to More at signup

  frequency: string;
  preferredSendTime: string;
  dayOfWeek?: string;
  dayOfMonth?: number;
  timezone?: string;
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

  // Double opt-in: nothing is delivered until the code is entered on the site.
  async sendWelcomeEmail(email: string, name: string | undefined, code: string, details: SignupDetails): Promise<boolean> {
    try {
      if (!this.apiKey) {
        console.error('[SimpleEmail] No Resend API key, cannot send welcome email');
        return false;
      }

      const first = name?.trim().split(/\s+/)[0];
      const schedule = describeSchedule(details);
      const topics = details.topics.map(topicLabel);
      const topicsLine = topics.length > 0 ? `More of: ${topics.join(', ')}` : `Topics: all ${STORY_TOPICS.length} on Normal`;
      const level = LEVEL_NAMES[details.level];
      const sections = sectionGuide(details.level);
      const shown = formatCode(code);

      const subject = `${shown} is your ${BRAND_NAME} code`;
      const preheader = `Enter it on the page you signed up on and your first brief arrives on schedule: ${schedule.toLowerCase()}.`;
      const teaches = '👍 More / 👎 Less teaches your brief';
      const teachesWhy = 'Tap them on any story and the topics you like rise to the top. Change anything later from your preferences.';

      const sectionRows = sections
        .map(
          (sec) => `<tr>
            <td valign="top" width="34" style="padding:0 0 10px;font-size:18px;">${sec.emoji}</td>
            <td valign="top" style="padding:0 0 10px;font-family:${FONT};font-size:15px;line-height:1.5;color:${C.body};"><strong style="color:${C.ink};">${escapeHtml(sec.label)}.</strong> ${escapeHtml(sec.description)}</td>
          </tr>`
        )
        .join('');
      const settingRow = (name: string, value: string) =>
        `<p style="margin:0 0 4px;font-family:${FONT};font-size:14px;color:${C.muted};">${name}</p><p style="margin:0 0 12px;font-family:${FONT};font-size:15px;font-weight:700;color:${C.ink};">${value}</p>`;

      const html = emailShell({
        title: subject,
        preheader,
        content: `
          ${h1(`One code and you’re in${first ? `, ${escapeHtml(first)}` : ''} 👋`)}
          ${p('Thanks for signing up! Enter this code on the page you signed up on, and we’ll start sending the AI news worth knowing, in a brief you can read over coffee.')}
          ${codeBox(code)}
          ${small('It works once, for 10 minutes. Closed the page? Sign in with this address and you’ll get a new code.', 'text-align:center;margin-bottom:28px;')}
          ${card(`
            <p style="margin:0 0 12px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.muted};">Here’s what you signed up for</p>
            ${settingRow('Your level', escapeHtml(level))}
            ${topics.length > 0 ? `<p style="margin:0 0 6px;font-family:${FONT};font-size:14px;color:${C.muted};">More of</p><div style="margin:0 0 12px;">${topics.map(chip).join('')}</div>` : settingRow('Topics', `All ${STORY_TOPICS.length} on Normal`)}
            ${settingRow('Delivery', `📬 ${escapeHtml(schedule)}`)}
          `)}
          <p style="margin:0 0 12px;font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.muted};">In every brief</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">${sectionRows}</table>
          ${p(`<strong style="color:${C.ink};">${teaches}.</strong> ${teachesWhy}`)}
        `,
        footer: `<p style="margin:0;">Didn’t sign up? Just ignore this email. We won’t send you anything unless you confirm.</p>`,
      });

      const text = [
        `One code and you're in${first ? `, ${first}` : ''}!`,
        '',
        'Enter this code on the page you signed up on to start getting your AI brief:',
        '',
        `    ${shown}`,
        '',
        "(It works once, for 10 minutes. Closed the page? Sign in with this address and you'll get a new code.)",
        '',
        "HERE'S WHAT YOU SIGNED UP FOR",
        `Your level: ${level}`,
        topicsLine,
        `Delivery: ${schedule}`,
        '',
        'IN EVERY BRIEF',
        ...sections.map((sec) => `${sec.emoji} ${sec.label}: ${sec.description}`),
        '',
        `${teaches}. ${teachesWhy}`,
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

  public async sendSignInCode(toEmail: string, code: string, name?: string): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send sign-in code: ${config.error}`);
      return false;
    }

    try {
      const first = name?.trim().split(/\s+/)[0];
      const shown = formatCode(code);
      const subject = `${shown} is your ${BRAND_NAME} code`;
      const html = emailShell({
        title: subject,
        preheader: 'Enter it on the sign-in page. It works for 10 minutes.',
        content: `
          ${h1(`Welcome back${first ? `, ${escapeHtml(first)}` : ''} 👋`)}
          ${p('Enter this code on the sign-in page and you’re in. No password needed.')}
          ${codeBox(code)}
          ${small('It works once, for 10 minutes.', 'text-align:center;')}
        `,
        footer: `<p style="margin:0;">Didn’t ask to sign in? You can ignore this email. Nobody can get in without this code.</p>`,
      });
      const text = [
        `Welcome back${first ? `, ${first}` : ''}!`,
        '',
        `Your ${BRAND_NAME} sign-in code:`,
        '',
        `    ${shown}`,
        '',
        'It works once, for 10 minutes.',
        "Didn't ask to sign in? You can ignore this email. Nobody can get in without this code.",
      ].join('\n');

      await this.send({ kind: 'account', to: toEmail, subject, html, text });
      return true;
    } catch (error) {
      console.error('[SimpleEmailService] Error sending sign-in code:', error);
      return false;
    }
  }

  // Codes for the Your brief page: confirming an email change (to the address
  // they have now, then to the new one) and deleting the account.
  public async sendAccountCode(toEmail: string, code: string, kind: 'confirm-email-change' | 'new-email' | 'delete'): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send account code: ${config.error}`);
      return false;
    }
    const shown = formatCode(code);
    const copy = {
      'confirm-email-change': {
        subject: `${shown} confirms your email change`,
        heading: 'Moving your brief to a new address?',
        body: 'Enter this code on the Your brief page to confirm it’s you. Next, we’ll send a second code to the new address.',
        ignore: 'Didn’t ask for this? Ignore it and nothing changes. Nobody can move your brief without this code.',
      },
      'new-email': {
        subject: `${shown} is the code for your new address`,
        heading: 'One more step',
        body: 'Enter this code on the Your brief page and your brief moves to this address.',
        ignore: 'Didn’t ask for this? Ignore it and nothing changes.',
      },
      delete: {
        subject: `${shown} confirms deleting your account`,
        heading: 'Deleting your account?',
        body: 'Enter this code on the Your brief page to delete your account, settings and history for good.',
        ignore: 'Didn’t ask for this? Ignore it and nothing is deleted. Nobody can delete your account without this code.',
      },
    }[kind];
    try {
      const html = emailShell({
        title: copy.subject,
        preheader: 'It works once, for 10 minutes.',
        content: `
          ${h1(copy.heading)}
          ${p(copy.body)}
          ${codeBox(code)}
          ${small('It works once, for 10 minutes.', 'text-align:center;')}
        `,
        footer: `<p style="margin:0;">${copy.ignore}</p>`,
      });
      const text = [copy.heading, '', copy.body, '', `    ${shown}`, '', 'It works once, for 10 minutes.', copy.ignore].join('\n');
      await this.send({ kind: 'account', to: toEmail, subject: copy.subject, html, text });
      return true;
    } catch (error) {
      console.error('[SimpleEmailService] Error sending account code:', error);
      return false;
    }
  }

  // To the old address once the brief has moved, so the owner hears of it if it wasn't them.
  public async sendEmailChanged(oldEmail: string, newEmail: string): Promise<boolean> {
    const config = this.validateConfiguration();
    if (!config.valid) {
      console.error(`[SimpleEmailService] Failed to send email-changed notice: ${config.error}`);
      return false;
    }
    try {
      const subject = 'Your brief has moved to a new address';
      const html = emailShell({
        title: subject,
        preheader: `From now on it goes to ${newEmail}.`,
        content: `
          ${h1('Your brief has moved')}
          ${p(`From now on your brief, and your sign-in codes, go to <strong style="color:${C.ink};">${escapeHtml(newEmail)}</strong>. This is the last email to this address.`)}
          ${p(`Wasn’t you? ${link(this.url('/contact'), 'Write to us')} straight away and we’ll put it back.`)}
        `,
      });
      const text = [
        'Your brief has moved',
        '',
        `From now on your brief, and your sign-in codes, go to ${newEmail}. This is the last email to this address.`,
        `Wasn't you? Write to us straight away and we'll put it back: ${this.url('/contact')}`,
      ].join('\n');
      await this.send({ kind: 'account', to: oldEmail, subject, html, text });
      return true;
    } catch (error) {
      console.error('[SimpleEmailService] Error sending email-changed notice:', error);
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
      const quoted = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
        <tr><td style="padding:14px 16px;border-left:3px solid ${C.line};background:#f8fafc;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};white-space:pre-wrap;"><strong style="color:${C.ink};">${escapeHtml(subject)}</strong>\n${escapeHtml(message)}</td></tr>
      </table>`;

      await this.send({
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
      });
      return true;
    } catch (error: any) {
      console.error(`[SimpleEmailService] Error sending contact form notification:`, error);
      return false;
    }
  }
}
