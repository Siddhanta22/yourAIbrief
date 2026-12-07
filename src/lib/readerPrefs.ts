import { z } from 'zod';

// A reader's delivery settings live in User.preferences (JSON). Readers who
// signed up before a setting existed simply get its default.

export const LENGTHS = ['quick', 'standard', 'deep'] as const;
export type Length = (typeof LENGTHS)[number];

const PER_SECTION: Record<Length, number> = { quick: 3, standard: 5, deep: 8 };

export function storiesPerSection(length: Length): number {
  return PER_SECTION[length];
}

export interface ReaderPrefs {
  frequency: 'daily' | 'weekly' | 'monthly';
  dayOfWeek: string;
  dayOfMonth: number;
  length: Length;
  extraStories: boolean; // the "What's Popping" section after the reader's own topics
  pausedUntil: string | null; // ISO time; nothing is sent before it
}

export function rawPreferences(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
}

export function readerPrefs(raw: unknown): ReaderPrefs {
  const p = rawPreferences(raw);
  const frequency = p.frequency === 'weekly' || p.frequency === 'monthly' ? p.frequency : 'daily';
  const day = parseInt(String(p.dayOfMonth ?? '1'), 10);
  return {
    frequency,
    dayOfWeek: typeof p.dayOfWeek === 'string' && p.dayOfWeek ? p.dayOfWeek : 'Monday',
    dayOfMonth: Number.isFinite(day) && day >= 1 && day <= 31 ? day : 1,
    length: (LENGTHS as readonly unknown[]).includes(p.length) ? (p.length as Length) : 'standard',
    extraStories: p.extraStories !== false,
    pausedUntil: typeof p.pausedUntil === 'string' ? p.pausedUntil : null,
  };
}

export function isPaused(raw: unknown, now: Date): boolean {
  const until = readerPrefs(raw).pausedUntil;
  return until !== null && new Date(until).getTime() > now.getTime();
}

export const preferenceChangeSchema = z
  .object({
    pauseDays: z.union([z.literal(14), z.literal(30)]),
    resume: z.literal(true),
    length: z.enum(LENGTHS),
    extraStories: z.boolean(),
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    dayOfWeek: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
    dayOfMonth: z.number().int().min(1).max(31),
  })
  .partial()
  .strict();

export type PreferenceChange = z.infer<typeof preferenceChangeSchema>;

const DAY_MS = 24 * 60 * 60 * 1000;

// Returns the new preferences JSON; settings the change doesn't mention are kept.
export function applyPreferenceChange(raw: unknown, change: PreferenceChange, now: Date): Record<string, unknown> {
  const next = rawPreferences(raw);
  if (change.pauseDays) next.pausedUntil = new Date(now.getTime() + change.pauseDays * DAY_MS).toISOString();
  if (change.resume) delete next.pausedUntil;
  for (const key of ['length', 'extraStories', 'frequency', 'dayOfWeek', 'dayOfMonth'] as const) {
    if (change[key] !== undefined) next[key] = change[key];
  }
  return next;
}
