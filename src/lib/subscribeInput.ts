import { z } from 'zod';
import { TOPIC_IDS } from './topics';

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
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().max(100).optional(),
  interests: z
    .array(z.string())
    .max(20)
    .default([])
    .transform((ids) => [...new Set(ids)].filter((id) => (TOPIC_IDS as readonly string[]).includes(id))),
  preferredSendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)').default('08:00'),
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

export function parseSubscribeInput(
  body: unknown
): { ok: true; data: SubscribeInput } | { ok: false; message: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    return { ok: false, message: `${issue.path.join('.') || 'body'}: ${issue.message}` };
  }
  return { ok: true, data: result.data };
}
