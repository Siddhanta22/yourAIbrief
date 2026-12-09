import { describe, it, expect } from 'vitest';
import { briefWhen } from './briefTime';

describe('briefWhen', () => {
  const now = new Date('2026-12-09T15:00:00Z'); // Wednesday afternoon in New York

  it('says today, tomorrow, the weekday, then the date', () => {
    expect(briefWhen('2026-12-09T20:00:00Z', 'America/New_York', now)).toBe('today at 3:00 PM');
    expect(briefWhen('2026-12-10T13:00:00Z', 'America/New_York', now)).toBe('tomorrow at 8:00 AM');
    expect(briefWhen('2026-12-11T13:00:00Z', 'America/New_York', now)).toBe('Friday at 8:00 AM');
    expect(briefWhen('2026-12-20T13:00:00Z', 'America/New_York', now)).toBe('Dec 20 at 8:00 AM');
  });

  it('counts days in the reader’s zone, not the server’s', () => {
    // 03:00 UTC on the 10th is still the evening of the 9th in New York.
    expect(briefWhen('2026-12-10T03:00:00Z', 'America/New_York', now)).toBe('today at 10:00 PM');
  });
});
