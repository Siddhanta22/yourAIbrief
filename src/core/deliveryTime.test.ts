import { describe, it, expect } from 'vitest';
import { isUserDue, nextBriefAt } from './deliveryTime';

describe('isUserDue', () => {
  it("sends at the user's local hour, not the server's UTC hour", () => {
    const user = { preferredSendTime: '08:00', timezone: 'Asia/Kolkata', preferences: { frequency: 'daily' } };

    // 08:00 IST is 02:30 UTC.
    expect(isUserDue(user, new Date('2026-12-07T02:30:00Z')).due).toBe(true);
    expect(isUserDue(user, new Date('2026-12-07T08:00:00Z')).due).toBe(false);
  });

  it('sends weekly issues only on the chosen weekday in the user’s own timezone', () => {
    const user = {
      preferredSendTime: '09:00',
      timezone: 'Asia/Tokyo',
      preferences: { frequency: 'weekly', dayOfWeek: 'Monday' },
    };

    // Monday 09:00 in Tokyo is still Sunday (00:00 UTC) in UTC.
    expect(isUserDue(user, new Date('2026-12-07T00:00:00Z')).due).toBe(true);
    // Tuesday 09:00 in Tokyo.
    expect(isUserDue(user, new Date('2026-12-08T00:00:00Z')).due).toBe(false);
  });

  it('treats a weekly subscriber with no day chosen as Monday, not every day', () => {
    const user = { preferredSendTime: '09:00', timezone: 'UTC', preferences: { frequency: 'weekly' } };

    expect(isUserDue(user, new Date('2026-12-07T09:00:00Z')).due).toBe(true); // Monday
    expect(isUserDue(user, new Date('2026-12-08T09:00:00Z')).due).toBe(false); // Tuesday
  });

  it('still sends when the hourly run is up to an hour late', () => {
    const user = { preferredSendTime: '07:00', timezone: 'UTC', preferences: { frequency: 'daily' } };

    expect(isUserDue(user, new Date('2026-12-07T08:05:00Z')).due).toBe(true);
    expect(isUserDue(user, new Date('2026-12-07T09:05:00Z')).due).toBe(false);
  });

  it('applies the late-run grace to the scheduled day, even across midnight', () => {
    const user = {
      preferredSendTime: '23:00',
      timezone: 'UTC',
      preferences: { frequency: 'weekly', dayOfWeek: 'Monday' },
    };

    // Monday 23:00's run arriving at 00:10 on Tuesday still delivers Monday's issue.
    expect(isUserDue(user, new Date('2026-12-08T00:10:00Z')).due).toBe(true);
    // A Sunday 23:00 slot run late into Monday is not Monday's slot.
    expect(isUserDue(user, new Date('2026-12-07T00:10:00Z')).due).toBe(false);
  });

  it('sends monthly issues on the chosen day, or the last day of shorter months', () => {
    const user = (dayOfMonth: string) => ({
      preferredSendTime: '07:00',
      timezone: 'UTC',
      preferences: { frequency: 'monthly', dayOfMonth },
    });

    expect(isUserDue(user('15'), new Date('2026-12-15T07:00:00Z')).due).toBe(true);
    expect(isUserDue(user('15'), new Date('2026-12-16T07:00:00Z')).due).toBe(false);
    // February 2027 has 28 days, so "31st" means the 28th.
    expect(isUserDue(user('31'), new Date('2027-02-28T07:00:00Z')).due).toBe(true);
    expect(isUserDue(user('31'), new Date('2027-02-27T07:00:00Z')).due).toBe(false);
  });
});

describe('pausing', () => {
  const user = (pausedUntil?: string) => ({
    preferredSendTime: '08:00',
    timezone: 'UTC',
    preferences: { frequency: 'daily', ...(pausedUntil ? { pausedUntil } : {}) },
  });

  it('sends nothing while a pause is running, and resumes once it ends', () => {
    expect(isUserDue(user('2026-12-20T00:00:00Z'), new Date('2026-12-10T08:00:00Z')).due).toBe(false);
    expect(isUserDue(user('2026-12-20T00:00:00Z'), new Date('2026-12-20T08:00:00Z')).due).toBe(true);
  });
});

describe('nextBriefAt', () => {
  it('finds the next delivery slot in the reader’s own timezone', () => {
    const daily = { preferredSendTime: '08:00', timezone: 'America/New_York', preferences: {} };
    // Monday 7 Dec, 10:00 New York: today's 8 AM has passed, so tomorrow 8 AM (13:00 UTC).
    expect(nextBriefAt(daily, new Date('2026-12-07T15:00:00Z'))).toEqual(new Date('2026-12-08T13:00:00Z'));

    const weekly = { preferredSendTime: '09:00', timezone: 'UTC', preferences: { frequency: 'weekly', dayOfWeek: 'Friday' } };
    expect(nextBriefAt(weekly, new Date('2026-12-07T15:00:00Z'))).toEqual(new Date('2026-12-11T09:00:00Z'));
  });

  it('counts a slot that is happening right now, since the hourly run still sends it', () => {
    const daily = { preferredSendTime: '15:00', timezone: 'UTC', preferences: {} };
    expect(nextBriefAt(daily, new Date('2026-12-07T15:40:00Z'))).toEqual(new Date('2026-12-07T15:00:00Z'));
  });

  it('gives up on a send time it cannot read', () => {
    expect(nextBriefAt({ preferredSendTime: 'soon', timezone: 'UTC' }, new Date('2026-12-07T15:00:00Z'))).toBeNull();
  });
});
