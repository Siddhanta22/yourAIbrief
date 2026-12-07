// Decisions about the emails around a reader's life with the brief: milestones,
// the first-week "Tune your brief" note, and checking in with quiet readers.
// Pure functions over stored facts, so they're tested without a database.

import { TOPIC_IDS } from './topics';

const DAY_MS = 24 * 60 * 60 * 1000;

export type Milestone = { kind: 'first' } | { kind: 'issue'; number: number } | { kind: 'anniversary'; years: number };

const ISSUE_MILESTONES = [10, 50, 100];
const ANNIVERSARY_WINDOW_DAYS = 30;

function fullYearsSince(joinedAt: Date, now: Date): number {
  let years = now.getUTCFullYear() - joinedAt.getUTCFullYear();
  if (addYears(joinedAt, years) > now) years -= 1;
  return years;
}

function addYears(date: Date, years: number): Date {
  const d = new Date(date);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d;
}

// A banner for this issue, if it is one worth marking. Issue milestones win;
// an anniversary that coincides shows on the next issue instead.
export function milestone(input: { issueNumber: number; joinedAt: Date; now: Date; anniversariesShown: number[] }): Milestone | null {
  const { issueNumber, joinedAt, now, anniversariesShown } = input;
  if (issueNumber === 1) return { kind: 'first' };
  if (ISSUE_MILESTONES.includes(issueNumber)) return { kind: 'issue', number: issueNumber };
  const years = fullYearsSince(joinedAt, now);
  if (years < 1 || anniversariesShown.includes(years)) return null;
  const since = now.getTime() - addYears(joinedAt, years).getTime();
  return since <= ANNIVERSARY_WINDOW_DAYS * DAY_MS ? { kind: 'anniversary', years } : null;
}

// Topics the reader keeps clicking (two stories or more) without following them.
// Ties go to the topic clicked first.
export function suggestTopics(clicks: { topic: string; url: string }[], following: string[]): string[] {
  const stories = new Map<string, Set<string>>();
  for (const c of clicks) {
    if (following.includes(c.topic) || !(TOPIC_IDS as readonly string[]).includes(c.topic)) continue;
    if (!stories.has(c.topic)) stories.set(c.topic, new Set());
    stories.get(c.topic)!.add(c.url);
  }
  return [...stories]
    .filter(([, urls]) => urls.size >= 2)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 2)
    .map(([topic]) => topic);
}

export type LifecycleStep = 'tune' | 'winback' | 'pause';

export const LIFECYCLE_HOURS_AFTER_BRIEF = 4;
const TUNE_AFTER_DAYS = 7;
const TUNE_UNTIL_DAYS = 21;
const QUIET_DAYS = 60;
const QUIET_BRIEFS = 4;
export const WINBACK_GRACE_DAYS = 14;

export interface LifecycleFacts {
  now: Date;
  localHour: number; // the reader's hour right now, in their timezone
  briefHour: number; // the hour their brief goes out
  paused: boolean;
  confirmedAt: Date;
  tuneSent: boolean;
  lastEngagedAt: Date; // last open, click, vote or settings change (or confirming)
  briefsSinceEngaged: number;
  winBackAskedAt: Date | null;
}

// What this hourly run should do for one reader, if anything.
export function lifecycleStep(f: LifecycleFacts): LifecycleStep | null {
  if (f.paused) return null;
  const days = (d: Date) => (f.now.getTime() - d.getTime()) / DAY_MS;
  const askedSinceEngaged = f.winBackAskedAt !== null && f.winBackAskedAt > f.lastEngagedAt;
  if (askedSinceEngaged) return days(f.winBackAskedAt!) >= WINBACK_GRACE_DAYS ? 'pause' : null;

  if (f.localHour !== (f.briefHour + LIFECYCLE_HOURS_AFTER_BRIEF) % 24) return null;
  if (days(f.lastEngagedAt) >= QUIET_DAYS && f.briefsSinceEngaged >= QUIET_BRIEFS) return 'winback';
  const sinceConfirmed = days(f.confirmedAt);
  if (!f.tuneSent && sinceConfirmed >= TUNE_AFTER_DAYS && sinceConfirmed < TUNE_UNTIL_DAYS) return 'tune';
  return null;
}
