import { describe, it, expect } from 'vitest';
import { readerSummary } from './readerSummary';

const reader = {
  preferences: { frequency: 'weekly', dayOfWeek: 'Friday', length: 'quick', level: 'builder' },
  preferredSendTime: '07:00',
  timezone: 'Europe/London',
  userInterests: [
    { category: 'chips', weight: 1 },
    { category: 'robots', weight: 1 },
    { category: 'culture', weight: -1 },
    { category: 'work', weight: 0 },
    { category: 'startups', weight: 1 }, // not one of the brief's topics
  ],
};

describe('readerSummary', () => {
  it('sums up a reader’s brief in their own words: level, topics up and down, length and schedule', () => {
    expect(readerSummary(reader)).toEqual({
      level: 'I build with it',
      more: ['Chips & Energy', 'Robots & Physical AI'],
      less: ['Culture & Society'],
      length: 'Skim ⚡',
      schedule: 'Every Friday at 7:00 AM (London time)',
    });
  });

  it('starts a reader with no settings as curious, every topic on Normal, Read, daily at 8', () => {
    expect(readerSummary({ preferences: null, preferredSendTime: null, timezone: null, userInterests: [] })).toEqual({
      level: 'I’m just keeping up',
      more: [],
      less: [],
      length: 'Read ☕',
      schedule: 'Every day at 8:00 AM (UTC)',
    });
  });
});
