import type { DailyStory } from './dailyBrief';
import type { Length, Level } from './readerPrefs';
import { LENGTHS } from './readerPrefs';
import { STORY_SECTIONS } from './taxonomy';
import { FULL_STORIES, MAX_OTHER_SIDES, ONE_LINERS, WORDS_PER_MINUTE } from './briefLength';

// The edition: a day's public brief (see dailyBrief.ts) laid out like the
// emailed brief, for the homepage and /brief/<day>.

// Enough stories for a Read-length brief: The Big One, 9 full stories, 5 one-liners.
export const FULL_EDITION = 15;

// Which saved day the homepage shows (days newest first): the newest one with
// enough stories. Early in a UTC day today's is still thin, so yesterday's is
// shown and fillingUp names the day that is on its way.
export function pickEdition(days: { day: string; stories: unknown[] }[]): { day: string; fillingUp: string | null } | null {
  if (days.length === 0) return null;
  const full = days.find((d) => d.stories.length >= FULL_EDITION);
  if (!full) return { day: days[0].day, fillingUp: null };
  return { day: full.day, fillingUp: full.day === days[0].day ? null : days[0].day };
}

export interface EditionLayout {
  bigOne: DailyStory | null;
  sections: { id: string; label: string; stories: DailyStory[] }[];
  lightning: DailyStory[]; // one line each
  more: DailyStory[]; // the rest of the day, best first, as a folded list of headlines
  number: { value: string; label: string; url: string } | null;
}

// The builder lean. Builders make things with AI (engineers, founders, students
// with projects): models, infrastructure, tools, research and startups move up;
// consumer features, culture, jobs and general politics move down. A nudge
// that scales with coverage, not a filter: each step of lean is worth 15% of a
// story's outlets, so it settles stories covered alike while a story most
// outlets covered still leads.
const BUILDER_SECTION: Record<string, number> = { hood: 2, lab: 1, drops: 1, money: 1, rulebook: -1 };
const BUILDER_TOPIC: Record<string, number> = {
  models: 2,
  agents: 2,
  chips: 1,
  business: 1,
  safety: 1,
  policy: -1,
  everyday: -2,
  work: -2,
  culture: -2,
};
const outlets = (s: DailyStory) => 1 + s.alsoCoveredBy.length;
const LEAN_STEP = 0.15;
const builderLean = (s: DailyStory) => (BUILDER_SECTION[s.section ?? 'drops'] ?? 0) + (BUILDER_TOPIC[s.topic ?? ''] ?? 0);
const builderScore = (s: DailyStory) => outlets(s) * (1 + LEAN_STEP * builderLean(s));

// The stories a reader at this level is shown, best first. Readers keeping up
// get the day's ranking without Under the Hood, as in their brief by default
// (a reader's own section switches don't apply to the public edition);
// builders get every story, re-ranked with the builder lean (a stable sort, so
// ties keep the saved order).
const forLevel = (stories: DailyStory[], level: Level) =>
  level === 'builder' ? [...stories].sort((a, b) => builderScore(b) - builderScore(a)) : stories.filter((s) => s.section !== 'hood');

// A day's stories (ranked by coverage, re-ranked for builders) laid out the
// way the brief at this length is (the emailed builder brief gets the lean
// in a later change): the top story leads, the next ones are written up in
// their sections, and the rest of the length's share are one-liners.
export function layEdition(stories: DailyStory[], level: Level, length: Length): EditionLayout {
  // The other side on the highest-ranked opinion pieces only.
  let sides = 0;
  const pool = forLevel(stories, level).map((s) => (s.otherSide && sides++ >= MAX_OTHER_SIDES ? { ...s, otherSide: null } : s));
  const [bigOne = null, ...rest] = pool;
  const full = rest.slice(0, FULL_STORIES[length]);
  const lightning = rest.slice(FULL_STORIES[length], FULL_STORIES[length] + ONE_LINERS[length]);
  const sections = STORY_SECTIONS.map((sec) => ({
    id: sec.id,
    label: sec.label,
    stories: full.filter((s) => (s.section ?? 'drops') === sec.id),
  })).filter((sec) => sec.stories.length > 0);
  const withNumber = [bigOne, ...full].find((s) => s?.figure);
  const shown = new Set([bigOne, ...full, ...lightning].map((s) => s?.url));
  return {
    bigOne,
    sections,
    lightning,
    // Best first for this level; for readers keeping up, Under the Hood joins in saved order.
    more: (level === 'builder' ? pool : stories).filter((s) => !shown.has(s.url)),
    number: withNumber?.figure ? { ...withNumber.figure, url: withNumber.url } : null,
  };
}

const wordCount = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;

// Minutes to read the whole edition at each length, as the brief counts them.
export function readingMinutes(stories: DailyStory[], level: Level): Record<Length, number> {
  const minutes = (length: Length) => {
    const e = layEdition(stories, level, length);
    const written = [e.bigOne, ...e.sections.flatMap((s) => s.stories)].filter((s): s is DailyStory => !!s);
    const words =
      written.reduce((n, s) => n + wordCount(s.title, s.summary, level === 'builder' ? s.builderWhy ?? s.whyItMatters : s.whyItMatters, s.otherSide), 0) +
      e.lightning.reduce((n, s) => n + wordCount(s.title), 0);
    return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  };
  return Object.fromEntries(LENGTHS.map((l) => [l, minutes(l)])) as Record<Length, number>;
}

// "Tuesday, December 8, 2026" for a saved day (UTC).
export function longDate(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
