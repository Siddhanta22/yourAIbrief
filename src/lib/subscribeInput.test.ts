import { describe, it, expect } from 'vitest';
import { parseSubscribeInput } from './subscribeInput';

const valid = {
  email: '  Alice@Example.com ',
  name: 'Alice',
  level: 'curious',
  topics: ['science', 'policy'],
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
    expect(parseSubscribeInput({ ...valid, topics: 'notarray' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, preferredSendTime: 'banana' }).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, frequency: 'hourly' }).ok).toBe(false);
    expect(parseSubscribeInput(null).ok).toBe(false);
  });

  it('needs the reader to say how close they are to AI', () => {
    const { level: _, ...noLevel } = valid;
    expect(parseSubscribeInput(noLevel).ok).toBe(false);
    expect(parseSubscribeInput({ ...valid, level: 'expert' }).ok).toBe(false);
    const builder = parseSubscribeInput({ ...valid, level: 'builder' });
    expect(builder.ok && builder.data.level).toBe('builder');
  });

  it('keeps only the brief’s own topics, and the topics are optional', () => {
    const result = parseSubscribeInput({ ...valid, topics: ['science', 'research', 'science', 'startups', 'nope'] });
    expect(result.ok && result.data.topics).toEqual(['science']);
    const { topics: _, ...noTopics } = valid;
    const skipped = parseSubscribeInput(noTopics);
    expect(skipped.ok && skipped.data.topics).toEqual([]);
  });

  it('takes at most 3 topics to turn up', () => {
    expect(parseSubscribeInput({ ...valid, topics: ['chips', 'robots', 'science'] }).ok).toBe(true);
    expect(parseSubscribeInput({ ...valid, topics: ['chips', 'robots', 'science', 'work'] }).ok).toBe(false);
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
