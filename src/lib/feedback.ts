// What a reader's 👍 / 👎 taps and clicks teach us. Everything here is a pure
// decision over stored events, so it can be tested without a database.

import { STORY_TOPIC_IDS, isStoryTopicId, type StoryTopicId } from './taxonomy';
import type { Level } from './readerPrefs';

export const STORY_VOTE = 'story_vote';

export const VOTE_REASONS = ['not_my_topic', 'knew_it', 'not_interesting', 'low_quality'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Signal {
  url: string;
  topic: string;
  kind: 'up' | 'down' | 'click';
  at: Date;
}

const SIGNAL_DAYS = 90;
const WEIGHT = { up: 3, down: -3, click: 1 } as const;

// A reader's More / Normal / Less for one topic. A setting the reader chose
// (a UserInterest row) is theirs and votes never change it. Otherwise their
// votes and clicks nudge the topic a little: never as far as More or Less,
// which only the reader sets, though the brief may offer it (topicToTurnDown).
export const TOPIC_SETTINGS = ['less', 'normal', 'more'] as const;
export type TopicSetting = (typeof TOPIC_SETTINGS)[number];

export interface TopicTaste {
  setting: TopicSetting;
  byHand: boolean;
  weight: number; // added to a story's 1-5 score when ranking it inside its section
}

export const SETTING_WEIGHT: Record<TopicSetting, number> = { less: -1, normal: 0, more: 1 };
// Each point of votes and clicks moves a topic a twentieth of a score point, at most half one.
const POINTS_PER_SCORE = 20;
const MAX_NUDGE = 0.5;

export function topicTaste(chosen: Partial<Record<string, TopicSetting>>, signals: Signal[], now: Date): Record<StoryTopicId, TopicTaste> {
  const points = signalPoints(signals, now);
  return Object.fromEntries(
    STORY_TOPIC_IDS.map((topic) => {
      const own = chosen[topic];
      if (own) return [topic, { setting: own, byHand: true, weight: SETTING_WEIGHT[own] }];
      const nudge = Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, (points.get(topic) ?? 0) / POINTS_PER_SCORE));
      return [topic, { setting: 'normal', byHand: false, weight: nudge }];
    })
  ) as Record<StoryTopicId, TopicTaste>;
}

// The topics a reader set by hand, from their UserInterest rows, where the
// weight is the setting's own (Less -1, Normal 0, More +1). Rows for topics
// that no longer exist are ignored.
export function chosenSettings(rows: { category: string; weight: number }[]): Partial<Record<StoryTopicId, TopicSetting>> {
  return Object.fromEntries(
    rows.filter((r) => isStoryTopicId(r.category)).map((r) => [r.category, r.weight > 0 ? 'more' : r.weight < 0 ? 'less' : 'normal'])
  );
}

// Points per topic: a story counts once for its latest vote and once if it was clicked at all.
function signalPoints(signals: Signal[], now: Date): Map<string, number> {
  const since = now.getTime() - SIGNAL_DAYS * DAY_MS;
  const votes = new Map<string, Signal>();
  const clicks = new Map<string, Signal>();
  for (const s of signals) {
    if (s.at.getTime() < since) continue;
    const seen = s.kind === 'click' ? clicks : votes;
    const prev = seen.get(s.url);
    if (!prev || prev.at <= s.at) seen.set(s.url, s);
  }
  const points = new Map<string, number>();
  for (const s of [...votes.values(), ...clicks.values()]) points.set(s.topic, (points.get(s.topic) ?? 0) + WEIGHT[s.kind]);
  return points;
}

export interface TopicMark {
  topic: string;
  at: Date;
}

const TURN_DOWN_AFTER = 3;

// After three different stories in one topic were marked "Not my topic", the
// next brief asks whether to show less of it. Asking resets the count, so a
// reader who says no isn't asked again until three more.
export function topicToTurnDown(
  taste: Record<StoryTopicId, TopicTaste>,
  notMyTopic: (TopicMark & { url: string })[],
  asked: TopicMark[]
): StoryTopicId | null {
  for (const topic of STORY_TOPIC_IDS) {
    if (taste[topic].setting === 'less') continue;
    const lastAsked = Math.max(0, ...asked.filter((a) => a.topic === topic).map((a) => a.at.getTime()));
    const stories = new Set(notMyTopic.filter((v) => v.topic === topic && v.at.getTime() > lastAsked).map((v) => v.url));
    if (stories.size >= TURN_DOWN_AFTER) return topic;
  }
  return null;
}

const BUILDER_SIGNALS = 5;
const BUILDER_WINDOW_DAYS = 30;

// "Want the builder version?" for a curious reader who, within a month, opened
// several technical stories (Lab Notes, Under the Hood) or marked news as
// "Already knew it". Asking resets the count. Never a silent switch.
export function offerBuilderLevel(opts: {
  level: Level;
  technicalReads: { url: string; at: Date }[];
  knewIt: { url: string; at: Date }[];
  lastAsked: Date | null;
  now: Date;
}): boolean {
  if (opts.level !== 'curious') return false;
  const since = Math.max(opts.now.getTime() - BUILDER_WINDOW_DAYS * DAY_MS, opts.lastAsked?.getTime() ?? 0);
  const stories = new Set([...opts.technicalReads, ...opts.knewIt].filter((s) => s.at.getTime() > since).map((s) => s.url));
  return stories.size >= BUILDER_SIGNALS;
}

export interface OutletReport {
  source: string;
  userId: string;
  at: Date;
}

export const REPORT_WINDOW_DAYS = 14;
const REPORTS_NEEDED = 3;

// Outlets that several readers recently called "Clickbait / low quality". Their
// stories go after everyone else's for every reader; as the reports pass two
// weeks old the outlet comes back on its own.
export function lowQualityOutlets(reports: OutletReport[], now: Date): Set<string> {
  const since = now.getTime() - REPORT_WINDOW_DAYS * DAY_MS;
  const readers = new Map<string, Set<string>>();
  for (const r of reports) {
    if (r.at.getTime() < since) continue;
    if (!readers.has(r.source)) readers.set(r.source, new Set());
    readers.get(r.source)!.add(r.userId);
  }
  return new Set([...readers].filter(([, users]) => users.size >= REPORTS_NEEDED).map(([source]) => source));
}
