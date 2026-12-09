import { z } from 'zod';
import { LIGHTNING, SECTION_IDS, TRY_THIS } from './taxonomy';

// A reader's delivery settings live in User.preferences (JSON). Readers who
// signed up before a setting existed simply get its default.

// Readers see these as Skim, Read and Dive; planIssue sets what each holds.
export const LENGTHS = ['quick', 'standard', 'deep'] as const;
export type Length = (typeof LENGTHS)[number];
export const LENGTH_NAMES: Record<Length, string> = { quick: 'Skim ⚡', standard: 'Read ☕', deep: 'Dive 📚' };

// Curious readers follow AI; builders make things with it. Builders get the
// stories ranked for builders (see builderLean), the builder "why it matters"
// lines, Under the Hood, and the builder term and tool.
export const LEVELS = ['curious', 'builder'] as const;
export type Level = (typeof LEVELS)[number];
// How each level is put to readers: "How close are you to AI?"
export const LEVEL_NAMES: Record<Level, string> = { builder: 'I build with it', curious: 'I’m just keeping up' };
// The level choice as signup and the preferences page offer it.
export const LEVEL_OPTIONS: { id: Level; label: string; detail: string }[] = [
  { id: 'builder', label: `🛠️ ${LEVEL_NAMES.builder}`, detail: 'New models, tools and research, the startups behind them, and what each means for what you’re building.' },
  { id: 'curious', label: `☕ ${LEVEL_NAMES.curious}`, detail: 'The AI news everyone’s talking about, in plain words, and what it means for you.' },
];

// The sections a reader can switch on and off, in issue order. The Big One is
// always on. Under the Hood is on for builders and off for curious readers
// until they switch it on.
export const SWITCHABLE_SECTIONS = [...SECTION_IDS, LIGHTNING, TRY_THIS] as const;
export type SwitchableSection = (typeof SWITCHABLE_SECTIONS)[number];
export const MIN_SECTIONS_ON = 2;

export interface ReaderPrefs {
  frequency: 'daily' | 'weekly' | 'monthly';
  dayOfWeek: string;
  dayOfMonth: number;
  length: Length;
  level: Level;
  sections: Partial<Record<SwitchableSection, boolean>>; // the reader's own switches; the rest follow their level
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
    level: p.level === 'builder' ? 'builder' : 'curious',
    sections: { ...(p.extraStories === false ? { lightning: false } : {}), ...sectionSwitches(p.sections) }, // extraStories: the Lightning Round's old switch
    pausedUntil: typeof p.pausedUntil === 'string' ? p.pausedUntil : null,
  };
}

function sectionSwitches(raw: unknown): ReaderPrefs['sections'] {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(
    Object.entries(raw).filter(([id, on]) => (SWITCHABLE_SECTIONS as readonly string[]).includes(id) && typeof on === 'boolean')
  );
}

// The sections this reader's issues have, in issue order.
export function shownSections(prefs: Pick<ReaderPrefs, 'level' | 'sections'>): SwitchableSection[] {
  return SWITCHABLE_SECTIONS.filter((id) => prefs.sections[id] ?? (id !== 'hood' || prefs.level === 'builder'));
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
    level: z.enum(LEVELS),
    sections: z.partialRecord(z.enum(SWITCHABLE_SECTIONS as unknown as [SwitchableSection, ...SwitchableSection[]]), z.boolean()),
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    dayOfWeek: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
    dayOfMonth: z.number().int().min(1).max(31),
  })
  .partial()
  .strict();

export type PreferenceChange = z.infer<typeof preferenceChangeSchema>;

const DAY_MS = 24 * 60 * 60 * 1000;

export class PreferenceError extends Error {}

// Returns the new preferences JSON; settings the change doesn't mention are kept.
// Throws a PreferenceError for a section or level change that would leave too few sections on.
export function applyPreferenceChange(raw: unknown, change: PreferenceChange, now: Date): Record<string, unknown> {
  const next = rawPreferences(raw);
  if (change.pauseDays) next.pausedUntil = new Date(now.getTime() + change.pauseDays * DAY_MS).toISOString();
  if (change.resume) delete next.pausedUntil;
  for (const key of ['length', 'level', 'frequency', 'dayOfWeek', 'dayOfMonth'] as const) {
    if (change[key] !== undefined) next[key] = change[key];
  }
  if (change.sections) next.sections = { ...sectionSwitches(next.sections), ...change.sections };
  if ((change.sections || change.level) && shownSections(readerPrefs(next)).length < MIN_SECTIONS_ON) {
    throw new PreferenceError(`Keep at least ${MIN_SECTIONS_ON} sections on, so your brief is more than one story.`);
  }
  return next;
}
