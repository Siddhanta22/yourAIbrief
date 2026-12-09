import { z } from 'zod';
import { isStoryTopicId } from './taxonomy';
import { LENGTHS, LEVELS, rawPreferences } from './readerPrefs';
import { SETTING_WEIGHT } from './feedback';

// Signup turns up at most this many topics; the rest start on Normal.
export const MAX_SIGNUP_TOPICS = 3;

// Briefs go out on the hour (the job runs hourly), so a send time is a whole hour.
export const sendHour = z.string().regex(/^([01]\d|2[0-3]):00$/, 'Use a whole hour, HH:00 (24-hour)');

export const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
// The send times readers choose from: "08:00", shown as "8:00 AM".
export const SEND_HOURS = Array.from({ length: 24 }, (_, h) => ({ value: `${String(h).padStart(2, '0')}:00`, label: hourLabel(h) }));

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function isKnownTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  name: z.string().trim().max(100).optional(),
  level: z.enum(LEVELS),
  // Set when the reader picked a length on the edition page before signing up.
  length: z.enum(LENGTHS).optional(),
  // The topics the reader is especially into: each starts on More.
  topics: z
    .array(z.string())
    .max(20)
    .default([])
    .transform((ids) => [...new Set(ids)].filter(isStoryTopicId))
    .refine((ids) => ids.length <= MAX_SIGNUP_TOPICS, `Pick up to ${MAX_SIGNUP_TOPICS} topics`),
  preferredSendTime: sendHour.default('08:00'),
  frequency: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  dayOfWeek: z.enum(WEEKDAYS).default('Monday'),
  dayOfMonth: z.coerce.number().int().min(1).max(31).default(1),
  timezone: z
    .string()
    .max(64)
    .default('UTC')
    .transform((tz) => (isKnownTimezone(tz) ? tz : 'UTC')),
});

export type SubscribeInput = z.infer<typeof schema>;

// What a reader can fix themselves, by field and kind of problem; anything
// else came from the form, not them.
const FRIENDLY: Record<string, Partial<Record<string, string>>> = {
  email: { invalid_format: 'Please enter a valid email address.', too_big: 'Please enter a valid email address.' },
  name: { too_big: 'Please keep your name under 100 characters.' },
  topics: { too_big: `Please pick up to ${MAX_SIGNUP_TOPICS} topics.`, custom: `Please pick up to ${MAX_SIGNUP_TOPICS} topics.` },
};
const FORM_PROBLEM = 'Something in the form didn’t look right. Please check it and try again.';

export function parseSubscribeInput(
  body: unknown
): { ok: true; data: SubscribeInput } | { ok: false; message: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    return { ok: false, message: FRIENDLY[String(issue.path[0])]?.[issue.code] ?? FORM_PROBLEM };
  }
  return { ok: true, data: result.data };
}

interface TopicRow {
  category: string;
  weight: number;
}

// What a signup saves. A returning reader (unsubscribed, now back) keeps the
// settings they made before, such as length, section switches and topic
// settings; their new answers go on top, and any pause ends.
export function signupSettings(
  before: { preferences: unknown; topics: TopicRow[] } | null,
  answers: Pick<SubscribeInput, 'level' | 'topics' | 'frequency' | 'dayOfWeek' | 'dayOfMonth'> & { length?: SubscribeInput['length'] }
): { preferences: Record<string, unknown>; topics: TopicRow[] } {
  const kept = { ...rawPreferences(before?.preferences) };
  delete kept.pausedUntil;
  const { level, frequency, dayOfWeek, dayOfMonth, length } = answers;
  // Topic settings made before stay; the topics picked now are set to More.
  const byTopic = new Map<string, TopicRow>();
  for (const t of before?.topics ?? []) if (isStoryTopicId(t.category)) byTopic.set(t.category, { category: t.category, weight: t.weight });
  for (const category of answers.topics) byTopic.set(category, { category, weight: SETTING_WEIGHT.more });
  return { preferences: { ...kept, frequency, dayOfWeek, dayOfMonth, level, ...(length ? { length } : {}) }, topics: [...byTopic.values()] };
}
