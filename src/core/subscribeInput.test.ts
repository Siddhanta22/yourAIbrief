import { describe, it, expect } from 'vitest';
import { parseSubscribeInput, signupSettings } from './subscribeInput';

const valid = {
  email: '  Alice@Example.com ',
  name: 'Alice',
  level: 'curious',
  topics: ['science', 'policy'],
  preferredSendTime: '07:00',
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

  it('says what to fix in words a reader understands', () => {
    const message = (input: unknown) => {
      const r = parseSubscribeInput(input);
      return r.ok ? null : r.message;
    };
    expect(message({ ...valid, email: 'ada@' })).toBe('Please enter a valid email address.');
    expect(message({ ...valid, name: 'x'.repeat(101) })).toBe('Please keep your name under 100 characters.');
    expect(message({ ...valid, topics: ['chips', 'robots', 'science', 'work'] })).toBe('Please pick up to 3 topics.');
    expect(message({ ...valid, preferredSendTime: 'banana' })).toBe('Something in the form didn’t look right. Please check it and try again.');
    expect(message({ ...valid, name: 42 })).toBe('Something in the form didn’t look right. Please check it and try again.');
    expect(message({ ...valid, topics: 'chips' })).toBe('Something in the form didn’t look right. Please check it and try again.');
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
      preferredSendTime: '07:00',
    });
  });

  it('takes a whole hour only, since briefs go out on the hour', () => {
    expect(parseSubscribeInput({ ...valid, preferredSendTime: '23:00' }).ok).toBe(true);
    expect(parseSubscribeInput({ ...valid, preferredSendTime: '07:30' }).ok).toBe(false);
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

describe('signupSettings', () => {
  const answers = { level: 'builder' as const, topics: ['chips' as const], frequency: 'weekly' as const, dayOfWeek: 'Friday' as const, dayOfMonth: 1 };

  it('starts a new reader from their answers, the topics they picked on More', () => {
    expect(signupSettings(null, answers)).toEqual({
      preferences: { frequency: 'weekly', dayOfWeek: 'Friday', dayOfMonth: 1, level: 'builder' },
      topics: [{ category: 'chips', weight: 1 }],
    });
  });

  it('saves the length picked on the edition page, so the first brief matches what they read', () => {
    expect(signupSettings(null, { ...answers, length: 'quick' }).preferences).toMatchObject({ length: 'quick' });
  });

  it('turns away a length that isn’t one of ours', () => {
    const parsed = parseSubscribeInput({ email: 'a@b.co', level: 'curious', length: 'novel' });
    expect(parsed.ok).toBe(false);
  });

  it('keeps a returning reader’s length, sections and topic settings, with the new answers on top', () => {
    const before = {
      preferences: { frequency: 'daily', length: 'deep', level: 'curious', sections: { lightning: false }, pausedUntil: '2026-12-01T00:00:00Z' },
      topics: [
        { category: 'policy', weight: -1 },
        { category: 'chips', weight: -1 },
        { category: 'startups', weight: 1 }, // an old topic: dropped
      ],
    };
    expect(signupSettings(before, answers)).toEqual({
      preferences: { frequency: 'weekly', dayOfWeek: 'Friday', dayOfMonth: 1, level: 'builder', length: 'deep', sections: { lightning: false } },
      topics: [
        { category: 'policy', weight: -1 },
        { category: 'chips', weight: 1 },
      ],
    });
  });
});
