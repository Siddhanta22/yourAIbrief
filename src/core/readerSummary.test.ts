import { describe, it, expect } from 'vitest';
import { describeSchedule } from './readerSummary';

describe('describeSchedule', () => {
  it('says when the brief comes, in the reader’s own time', () => {
    expect(describeSchedule({ frequency: 'weekly', dayOfWeek: 'Friday', preferredSendTime: '07:00', timezone: 'Europe/London' })).toBe(
      'Every Friday at 7:00 AM (London time)'
    );
    expect(describeSchedule({ frequency: 'monthly', dayOfMonth: 2, preferredSendTime: '18:00', timezone: 'America/New_York' })).toBe(
      'On the 2nd of each month at 6:00 PM (New York time)'
    );
  });

  it('starts a reader with no zone on UTC', () => {
    expect(describeSchedule({ frequency: 'daily', preferredSendTime: '08:00' })).toBe('Every day at 8:00 AM (UTC)');
  });
});
