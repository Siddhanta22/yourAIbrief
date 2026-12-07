import { describe, it, expect } from 'vitest';
import { parseSubscribeInput } from './subscribeInput';

const valid = {
  email: '  Alice@Example.com ',
  name: 'Alice',
  interests: ['research', 'policy'],
  preferredSendTime: '08:30',
  frequency: 'weekly',
  dayOfWeek: 'Friday',
  timezone: 'Asia/Kolkata',
};

describe('parseSubscribeInput', () => {
  it('normalizes the email so sign-in can find the account later', () => {
    const result = parseSubscribeInput(valid);
    expect(result.ok && result.data.email).toBe('alice@example.com');
  });

  it('rejects input that would break the delivery job', () => {
    expect(parseSubscribeInput({ ...valid, email: '@' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, interests: 'notarray' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, preferredSendTime: 'banana' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, frequency: 'hourly' }).ok).toBe(false);
    expect(parseSubscribeInput(null).ok).toBe(false);
  });

  it('keeps only topics a subscriber can actually pick', () => {
    const result = parseSubscribeInput({ ...valid, interests: ['research', 'big-tech', 'research', 'nope'] });
    expect(result.ok && result.data.interests).toEqual(['research']);
  });

  it('keeps the schedule details delivery depends on', () => {
    const result = parseSubscribeInput(valid);
    expect(result.ok && result.data).toMatchObject({
      timezone: 'Asia/Kolkata',
      frequency: 'weekly',
      dayOfWeek: 'Friday',
      preferredSendTime: '08:30',
    });
  });

  it('falls back to UTC for a timezone the server does not recognise', () => {
    const result = parseSubscribeInput({ ...valid, timezone: 'Mars/Olympus_Mons' });
    expect(result.ok && result.data.timezone).toBe('UTC');
  });

  it('rejects a weekday or day of month that does not exist', () => {
    expect(parseSubscribeInput({ ...valid, dayOfWeek: 'Funday' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, frequency: 'monthly', dayOfMonth: '32' }).ok).toBe(false);
  });
});
