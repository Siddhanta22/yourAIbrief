import { describe, it, expect } from 'vitest';
import { describeSchedule } from './simple-email';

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
