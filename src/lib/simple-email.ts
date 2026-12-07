import { Resend } from 'resend';
import { escapeHtml, type RenderedEmail } from './newsletterEmail';
import { buildUnsubscribeUrl } from './signedLinks';

export class SimpleEmailService {
  private apiKey: string;
  private fromEmail: string;
  private fromName: string;
  private resend: Resend | null;

  constructor() {
    this.apiKey = process.env.RESEND_API_KEY || '';
    this.fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    this.fromName = process.env.RESEND_FROM_NAME || 'YourAIbrief';
    this.resend = this.apiKey ? new Resend(this.apiKey) : null;
  }

  private get from(): string {
    return `${this.fromName} <${this.fromEmail}>`;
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

  private async send(msg: { to: string; subject: string; html: string; replyTo?: string; headers?: Record<string, string> }): Promise<void> {
    if (!this.resend) {
      throw new Error('Resend API key not configured');
    }
    const { error } = await this.resend.emails.send({
      from: this.from,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      replyTo: msg.replyTo,
      headers: msg.headers,
    });
    if (error) {
      throw error;
    }
  }

  // Sends one rendered newsletter. Throws on failure so the caller can record it.
  async sendNewsletter(to: string, email: RenderedEmail): Promise<void> {
    await this.send({ to, subject: email.subject, html: email.html, headers: email.headers });
  }

  async sendWelcomeEmail(email: string, name?: string, verifyLink?: string): Promise<boolean> {
    try {
      if (!this.apiKey) {
        console.error('[SimpleEmail] No Resend API key, cannot send welcome email');
        return false;
      }

      const ctaLink = verifyLink || process.env.NEXTAUTH_URL || 'http://localhost:3000';
      const ctaLabel = verifyLink ? 'Confirm & Sign In' : 'Explore Our Website';

      await this.send({
        to: email,
        subject: 'Welcome to YourAIbrief! 🎉',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #0284c7; margin: 0; letter-spacing: -0.5px; font-size: 22px;">YourAIbrief</h1>
              <p style="color: #6b7280; margin: 10px 0;">Your Daily AI Intelligence</p>
            </div>

            <div style="background: #f8fafc; padding: 30px; border-radius: 10px; margin-bottom: 20px;">
              <h2 style="color: #1f2937; margin: 0 0 20px 0;">Welcome to the YourAIbrief! 🎉</h2>
              <p style="color: #374151; line-height: 1.6; margin-bottom: 20px;">
                Hi ${escapeHtml(name || 'there')},<br><br>
                Thank you for subscribing to our YourAIbrief! You're now part of a community of AI enthusiasts,
                researchers, and developers who stay ahead of the curve with curated AI news and insights.
              </p>

              <div style="background: #ffffff; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="color: #1f2937; margin: 0 0 15px 0;">What to expect:</h3>
                <ul style="color: #374151; margin: 0; padding-left: 20px;">
                  <li>Daily AI news and breakthroughs</li>
                  <li>Expert analysis and insights</li>
                  <li>Industry trends and developments</li>
                  <li>Practical AI applications</li>
                </ul>
              </div>

              <p style="color: #374151; line-height: 1.6; margin-bottom: 20px;">
                ${verifyLink
                  ? 'Please confirm your email below. Your first newsletter will arrive at the time you chose once you have confirmed.'
                  : 'Your first newsletter will arrive at the time you chose.'}
              </p>

              <div style="text-align: center; margin: 30px 0;">
                <a href="${escapeHtml(ctaLink)}"
                   style="background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 6px;
                          display: inline-block; font-weight: bold; text-decoration: none;">
                  ${ctaLabel}
                </a>
              </div>
              ${verifyLink ? '<p style="color: #9ca3af; font-size: 12px; text-align: center;">This link expires in 15 minutes and can only be used once.</p>' : ''}
            </div>

            <div style="text-align: center; color: #6b7280; font-size: 12px;">
              <p>You're receiving this because you subscribed to YourAIbrief.</p>
              <p>If you didn't sign up or want to unsubscribe, <a href="${escapeHtml(buildUnsubscribeUrl(process.env.NEXTAUTH_URL || 'http://localhost:3000', email))}" style="color: #6b7280;">click here</a>.</p>
            </div>
          </div>
        `,
      });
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
      await this.send({
        to: toEmail,
        subject: 'Your YourAIbrief sign-in link',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #0284c7; margin: 0; letter-spacing: -0.5px; font-size: 22px;">YourAIbrief</h1>
            </div>
            <div style="background: #f8fafc; padding: 30px; border-radius: 10px;">
              <h2 style="color: #1f2937; margin: 0 0 20px 0;">Hi ${escapeHtml(name || 'there')},</h2>
              <p style="color: #374151; line-height: 1.6;">
                Click below to securely sign in to your YourAIbrief account.
              </p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${escapeHtml(link)}" style="background: #2563eb; color: #ffffff; padding: 12px 24px;
                        border-radius: 6px; display: inline-block; font-weight: bold; text-decoration: none;">
                  Sign in to YourAIbrief
                </a>
              </div>
              <p style="color: #9ca3af; font-size: 12px; text-align: center;">
                This link expires in 15 minutes and can only be used once. If you didn't request this, you can safely ignore this email.
              </p>
            </div>
          </div>
        `,
      });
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
      await this.send({
        to: toEmail,
        subject: 'You\'ve been unsubscribed from YourAIbrief',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #dc2626; margin: 0;">📧 Unsubscribed</h1>
              <p style="color: #6b7280; margin: 10px 0;">YourAIbrief</p>
            </div>

            <div style="background: #f8fafc; padding: 30px; border-radius: 10px; margin-bottom: 20px;">
              <h2 style="color: #1f2937; margin: 0 0 20px 0;">Goodbye ${escapeHtml(userName || 'there')},</h2>
              <p style="color: #374151; line-height: 1.6; margin-bottom: 20px;">
                You have successfully unsubscribed from YourAIbrief. You will no longer receive our newsletters.
              </p>
              <p style="color: #374151; line-height: 1.6; margin-bottom: 20px;">
                We're sorry to see you go! If you change your mind, you can always resubscribe by visiting our website.
              </p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${process.env.NEXTAUTH_URL || 'http://localhost:3000'}" style="background: #2563eb; color: #ffffff; padding: 12px 24px;
                        border-radius: 6px; display: inline-block; font-weight: bold; text-decoration: none;">
                  Resubscribe
                </a>
              </div>
            </div>

            <div style="text-align: center; color: #6b7280; font-size: 12px;">
              <p>Thank you for being part of our community!</p>
              <p>If you have any questions, feel free to reply to this email.</p>
            </div>
          </div>
        `,
      });
      console.log(`[SimpleEmailService] Unsubscribe confirmation email sent to ${toEmail}`);
      return true;
    } catch (error: any) {
      console.error(`[SimpleEmailService] Error sending unsubscribe confirmation to ${toEmail}:`, error);
      return false;
    }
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
      await Promise.all([
        // Notification to admin (from address)
        this.send({
          to: this.fromEmail,
          replyTo: contactEmail,
          subject: `Contact Form: ${subject}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <h2 style="color: #1f2937; margin: 0 0 20px 0;">New Contact Form Submission</h2>
              <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
                <p><strong>From:</strong> ${escapeHtml(contactName)} (${escapeHtml(contactEmail)})</p>
                <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
                <p><strong>Message:</strong></p>
                <div style="background: #ffffff; padding: 15px; border-radius: 6px; margin-top: 10px; white-space: pre-wrap;">${escapeHtml(message)}</div>
              </div>
              <p style="color: #6b7280; font-size: 12px;">You can reply directly to this email to respond to ${escapeHtml(contactName)}.</p>
            </div>
          `,
        }),
        // Confirmation to user
        this.send({
          to: contactEmail,
          subject: 'We received your message',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="color: #0284c7; margin: 0; letter-spacing: -0.5px; font-size: 22px;">YourAIbrief</h1>
              </div>
              <div style="background: #f8fafc; padding: 30px; border-radius: 10px;">
                <h2 style="color: #1f2937; margin: 0 0 20px 0;">Thank you for contacting us!</h2>
                <p style="color: #374151; line-height: 1.6;">
                  Hi ${escapeHtml(contactName)},<br><br>
                  We've received your message and will get back to you as soon as possible.
                </p>
              </div>
            </div>
          `,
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
