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
    await new SimpleEmailService().sendSignInEmail('sam@example.com', 'https://youraibrief.com/auth/verify?t=1');
    expect(sent[0].from).toBe('YourAIbrief <hello@youraibrief.com>');
    expect(sent[0].replyTo).toBe('hello@youraibrief.com');
  });

  it('sends the newsletter from the newsletter address, with replies to the reply inbox', async () => {
    await new SimpleEmailService().sendNewsletter('sam@example.com', { subject: 's', html: '<p>h</p>', text: 't', headers: {} });
    expect(sent[0].from).toBe('YourAIbrief <brief@youraibrief.com>');
    expect(sent[0].replyTo).toBe('hello@youraibrief.com');
  });

  it('delivers contact-form messages to the reply inbox, answerable with one reply', async () => {
    await new SimpleEmailService().sendContactFormNotification('ana@example.com', 'Ana', 'Hi', 'Hello there');
    const toUs = sent.find((m) => m.to === 'hello@youraibrief.com')!;
    expect(toUs.replyTo).toBe('ana@example.com');
    expect(sent.find((m) => m.to === 'ana@example.com')).toBeDefined();
  });
});

describe('describeSchedule', () => {
  it('describes each frequency in plain words', () => {
    expect(describeSchedule({ interests: [], frequency: 'daily', preferredSendTime: '08:00', timezone: 'America/New_York' })).toBe(
      'Every day at 8:00 AM (New York time)'
    );
    expect(describeSchedule({ interests: [], frequency: 'weekly', preferredSendTime: '18:30', dayOfWeek: 'Friday', timezone: 'UTC' })).toBe(
      'Every Friday at 6:30 PM (UTC)'
    );
    expect(describeSchedule({ interests: [], frequency: 'monthly', preferredSendTime: '00:05', dayOfMonth: 22 })).toBe(
      'On the 22nd of each month at 12:05 AM (UTC)'
    );
  });
});
