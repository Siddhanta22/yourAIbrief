// What a reader's 👍 / 👎 taps and clicks teach us. Everything here is a pure
// decision over stored events, so it can be tested without a database.

export const STORY_VOTE = 'story_vote';

export const VOTE_REASONS = ['not_my_topic', 'knew_it', 'not_interesting', 'low_quality'] as const;
export type VoteReason = (typeof VOTE_REASONS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Signal {
  url: string;
  topic: string;
  kind: 'up' | 'down' | 'click';
  at: Date;
}

const SIGNAL_DAYS = 90;
const WEIGHT = { up: 3, down: -3, click: 1 } as const;

// The reader's topics, best liked first. A story counts once for its latest
// vote and once if it was clicked at all; ties keep the signup order.
export function sectionOrder(topics: string[], signals: Signal[], now: Date): string[] {
  const since = now.getTime() - SIGNAL_DAYS * DAY_MS;
  const votes = new Map<string, Signal>();
  const clicks = new Map<string, Signal>();
  for (const s of signals) {
    if (s.at.getTime() < since) continue;
    const seen = s.kind === 'click' ? clicks : votes;
    const prev = seen.get(s.url);
    if (!prev || prev.at <= s.at) seen.set(s.url, s);
  }
  const score = new Map<string, number>();
  for (const s of [...votes.values(), ...clicks.values()]) score.set(s.topic, (score.get(s.topic) ?? 0) + WEIGHT[s.kind]);
  return topics
    .map((topic, i) => ({ topic, i, score: score.get(topic) ?? 0 }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((t) => t.topic);
}

export interface TopicMark {
  topic: string;
  at: Date;
}

const DROP_AFTER = 3;

// After three different stories in one topic were marked "Not my topic", the
// next brief asks whether to drop it. Asking resets the count, so a reader who
// says no isn't asked again until three more.
export function topicToDrop(topics: string[], notMyTopic: (TopicMark & { url: string })[], asked: TopicMark[]): string | null {
  for (const topic of topics) {
    const lastAsked = Math.max(0, ...asked.filter((a) => a.topic === topic).map((a) => a.at.getTime()));
    const stories = new Set(notMyTopic.filter((v) => v.topic === topic && v.at.getTime() > lastAsked).map((v) => v.url));
    if (stories.size >= DROP_AFTER) return topic;
  }
  return null;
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
