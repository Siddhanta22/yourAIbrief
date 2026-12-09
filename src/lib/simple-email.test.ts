import { describe, it, expect, vi, beforeEach } from 'vitest';

// Resend is the outside world: capture what we would send instead of sending it.
const sent: Array<Record<string, any>> = [];
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: async (msg: Record<string, any>) => (sent.push(msg), { data: { id: 'x' }, error: null }) };
  },
}));

import { SimpleEmailService, describeSchedule } from './simple-email';

beforeEach(() => {
  sent.length = 0;
  process.env.RESEND_API_KEY = 'test-key';
  process.env.RESEND_FROM_EMAIL = 'brief@youraibrief.com';
  process.env.RESEND_ACCOUNT_FROM_EMAIL = 'hello@youraibrief.com';
  process.env.RESEND_REPLY_TO = 'hello@youraibrief.com';
  process.env.RESEND_FROM_NAME = 'YourAIbrief';
  process.env.NEXTAUTH_URL = 'https://youraibrief.com';
});

describe('who emails come from', () => {
  it('sends account emails from the account address, with replies to the reply inbox', async () => {
    await new SimpleEmailService().sendSignInCode('sam@example.com', '482913');
    expect(sent[0].from).toBe('YourAIbrief <hello@youraibrief.com>');
    expect(sent[0].replyTo).toBe('hello@youraibrief.com');
  });

  it('sends the newsletter from the newsletter address, with replies to the reply inbox', async () => {
    await new SimpleEmailService().sendNewsletter('sam@example.com', { subject: 's', html: '<p>h</p>', text: 't', headers: {} });
    expect(sent[0].from).toBe('YourAIbrief <brief@youraibrief.com>');
    expect(sent[0].replyTo).toBe('hello@youraibrief.com');
  });

  it('delivers contact-form messages to the reply inbox, answerable with one reply, and emails no one else', async () => {
    await new SimpleEmailService().sendContactFormNotification('ana@example.com', 'Ana', 'Hi', 'Hello there');
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('hello@youraibrief.com');
    expect(sent[0].replyTo).toBe('ana@example.com');
  });
});

describe('the code emails', () => {
  const noLinks = (html: string) => (html.match(/href="([^"]+)"/g) ?? []).filter((h) => /auth|verify|signin|token|code/i.test(h));

  it('puts the sign-in code first in the subject, and in the body with no link to click', async () => {
    await new SimpleEmailService().sendSignInCode('sam@example.com', '482913', 'Sam Lee');
    const { subject, html, text } = sent[0];
    expect(subject).toBe('482 913 is your YourAIbrief code');
    expect(html).toContain('482 913');
    expect(text).toContain('482 913');
    expect(text).toContain('10 minutes');
    expect(noLinks(html)).toEqual([]);
  });

  it('confirms a signup with a code, not a link', async () => {
    await new SimpleEmailService().sendWelcomeEmail('sam@example.com', 'Sam Lee', '482913', { level: 'curious', topics: [], frequency: 'daily', preferredSendTime: '08:00', timezone: 'UTC' });
    const { subject, html, text } = sent[0];
    expect(subject).toBe('482 913 is your YourAIbrief code');
    expect(text).toContain('482 913');
    expect(noLinks(html)).toEqual([]);
  });
});

describe('the confirm email', () => {
  const details: { level: 'curious' | 'builder'; topics: string[]; frequency: string; preferredSendTime: string; timezone: string } = { level: 'curious', topics: ['chips', 'robots'], frequency: 'daily', preferredSendTime: '08:00', timezone: 'UTC' };
  const confirm = async (d: Partial<typeof details> = {}) => {
    await new SimpleEmailService().sendWelcomeEmail('sam@example.com', 'Sam Lee', '482913', { ...details, ...d });
    return sent[0] as { subject: string; html: string; text: string };
  };

  it('repeats the level, the topics turned up and the schedule the reader picked', async () => {
    const { text } = await confirm();
    expect(text).toContain('Your level: I’m just keeping up');
    expect(text).toContain('More of: Chips & Energy, Robots & Physical AI');
    expect(text).toContain('Delivery: Every day at 8:00 AM (UTC)');
  });

  it('says every topic stays on Normal when the reader skipped the topics', async () => {
    const { text, html } = await confirm({ topics: [] });
    expect(text).toContain('Topics: all 11 on Normal');
    expect(html).not.toContain('More of');
  });

  it('explains what’s in each brief and that 👍 More / 👎 Less teach it', async () => {
    const { text } = await confirm();
    expect(text).toContain('⭐ The Big One');
    expect(text).toContain('🚀 Fresh Drops');
    expect(text).not.toContain('Under the Hood');
    expect(text).toContain('👍 More / 👎 Less teaches your brief');
    expect(text).not.toMatch(/Only what you picked/);
  });

  it('shows builders the builder level and Under the Hood', async () => {
    const { text } = await confirm({ level: 'builder' });
    expect(text).toContain('Your level: I build with it');
    expect(text).toContain('🔧 Under the Hood');
  });
});

describe('describeSchedule', () => {
  it('names the hour a brief really goes out, for a time saved with minutes before times were hourly', () => {
    expect(describeSchedule({ frequency: 'daily', preferredSendTime: '07:30', timezone: 'UTC' })).toBe('Every day at 7:00 AM (UTC)');
  });

  it('describes each frequency in plain words', () => {
    expect(describeSchedule({ frequency: 'daily', preferredSendTime: '08:00', timezone: 'America/New_York' })).toBe(
      'Every day at 8:00 AM (New York time)'
    );
    expect(describeSchedule({ frequency: 'weekly', preferredSendTime: '18:00', dayOfWeek: 'Friday', timezone: 'UTC' })).toBe(
      'Every Friday at 6:00 PM (UTC)'
    );
    expect(describeSchedule({ frequency: 'monthly', preferredSendTime: '00:00', dayOfMonth: 22 })).toBe(
      'On the 22nd of each month at 12:00 AM (UTC)'
    );
  });
});
