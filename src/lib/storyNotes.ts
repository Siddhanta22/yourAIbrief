import type { Extras, Figure } from './extras';
import type { SectionId, StoryTopicId } from './taxonomy';

// "Why it matters" lines (and a summary where the source gave none), written
// by Claude ahead of the sends. Each hour: save what the last batch wrote,
// then send the stories that still need a note. Stories too new to have one
// go out with the source's own summary. Once a day the batch also asks for
// the extras (term, tool and quiz) from the week's most-covered stories.

export interface StoryInput {
  url: string;
  title: string;
  source: string;
  summary: string;
}

export interface StoryNote {
  url: string;
  whyItMatters: string | null; // for curious readers, in plain words
  builderWhy?: string | null; // for readers who build with AI
  summary: string | null; // only when the source had no usable summary
  figure?: Figure | null; // a striking number from the story, for the number box
  // Claude's filing; null keeps the keyword sorting (see storySort)
  section?: SectionId | null;
  topic?: StoryTopicId | null;
  score?: number | null; // 1-5; stories below 3 never reach an issue
  opinion?: boolean; // an opinion or analysis piece (the 💬 tag)
  otherSide?: string | null; // the strongest fair counterpoint, opinion pieces only
}

// What Claude writes each day; the builders' tool comes from Hugging Face instead (see trendingModels).
export type ExtrasDraft = Omit<Extras, 'id' | 'builderTool'>;
const NO_EXTRAS: ExtrasDraft = { term: null, builderTerm: null, tool: null, quiz: null };

export interface Headline {
  url: string;
  title: string;
  source: string;
}

// groups: stories Claude judged to be the same news, by URL.
// extras: present only if the batch asked for them; null when they failed and can be retried.
export type BatchOutcome =
  | { status: 'running' }
  | { status: 'ended'; notes: StoryNote[]; retry: string[]; groups: string[][]; extras?: ExtrasDraft | null };

export interface StoryWriter {
  // Notes for the stories, plus one request grouping the headlines that are the
  // same news, and with extrasFrom one asking for the day's extras. Returns the batch id.
  submit(stories: StoryInput[], headlines: Headline[], extrasFrom?: StoryInput[]): Promise<string>;
  // urls: the stories sent in that batch; known: every story we might hear about (for groups and extras)
  collect(batchId: string, urls: string[], known: StoryInput[]): Promise<BatchOutcome>;
}

export interface NoteStore {
  // extras: set when the batch also carries that day's extras
  pendingBatches(): Promise<{ batchId: string; urls: string[]; extras?: { day: string; attempts: number; sentFrom: StoryInput[] } }[]>;
  handled(urls: string[]): Promise<Set<string>>; // has a note, or is being written
  attempts(urls: string[]): Promise<Map<string, number>>;
  markSubmitted(urls: string[], batchId: string): Promise<void>; // counts an attempt
  save(notes: StoryNote[]): Promise<void>;
  release(urls: string[]): Promise<void>; // free to be sent again
  saveSameAs(pairs: { url: string; sameAs: string }[]): Promise<void>;
  extrasAsked(day: string): Promise<boolean>; // written, or being written
  markExtrasSubmitted(day: string, batchId: string, sentFrom: StoryInput[]): Promise<void>; // counts an attempt
  saveExtras(day: string, extras: ExtrasDraft): Promise<void>;
  releaseExtras(day: string): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const NOTE_MAX_AGE_DAYS = 7;
const MAX_ATTEMPTS = 2;
const DEFAULT_LIMIT = 300;
const HEADLINE_WINDOW_MS = 2 * DAY_MS;
// Same-news grouping is the priciest request in a run, so it is asked for on
// every third hourly run (00:00, 03:00… UTC). Between them, similar headlines
// are still merged by wording (see storyClusters).
const GROUPING_EVERY_HOURS = 3;
const EXTRAS_STORIES = 60;

export async function refreshNotes(opts: {
  pool: (StoryInput & { publishedAt: Date; alsoCoveredBy?: unknown[] })[];
  store: NoteStore;
  writer: StoryWriter;
  now: Date;
  limit?: number;
}): Promise<{ saved: number; submitted: number }> {
  const { store, writer, now } = opts;
  const published = new Map(opts.pool.map((s) => [s.url, new Date(s.publishedAt).getTime()]));
  const known = opts.pool.map(({ url, title, source, summary }) => ({ url, title, source, summary }));
  let saved = 0;

  for (const { batchId, urls, extras } of await store.pendingBatches()) {
    // Extras are checked against the stories they were written from, even
    // ones that have since aged out of the pool.
    const sent = (extras?.sentFrom ?? []).filter((s) => !published.has(s.url));
    const outcome = await writer.collect(batchId, urls, [...known, ...sent]);
    if (outcome.status === 'running') continue;
    if (extras) {
      if (outcome.extras) await store.saveExtras(extras.day, outcome.extras);
      else if (extras.attempts >= MAX_ATTEMPTS) await store.saveExtras(extras.day, NO_EXTRAS);
      else await store.releaseExtras(extras.day);
    }
    // Each story in a group points at the group's first report.
    const pairs = outcome.groups.flatMap((group) => {
      const inPool = group.filter((u) => published.has(u)).sort((a, b) => published.get(a)! - published.get(b)!);
      return inPool.slice(1).map((url) => ({ url, sameAs: inPool[0] }));
    });
    if (pairs.length) await store.saveSameAs(pairs);
    const tries = await store.attempts(outcome.retry);
    const givenUp = outcome.retry.filter((u) => (tries.get(u) ?? 0) >= MAX_ATTEMPTS);
    await store.save([...outcome.notes, ...givenUp.map((url) => ({ url, whyItMatters: null, summary: null }))]);
    await store.release(outcome.retry.filter((u) => !givenUp.includes(u)));
    saved += outcome.notes.length;
  }

  const since = now.getTime() - NOTE_MAX_AGE_DAYS * DAY_MS;
  const recent = opts.pool
    .filter((s) => new Date(s.publishedAt).getTime() >= since)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  const done = await store.handled(recent.map((s) => s.url));
  const todo = recent.filter((s) => !done.has(s.url)).slice(0, opts.limit ?? DEFAULT_LIMIT);
  const day = now.toISOString().slice(0, 10);
  const extrasDue = recent.length > 0 && !(await store.extrasAsked(day));
  if (todo.length === 0 && !extrasDue) return { saved, submitted: 0 };

  const input = ({ url, title, source, summary }: StoryInput) => ({ url, title, source, summary });
  const headlines = recent
    .filter((s) => new Date(s.publishedAt).getTime() >= now.getTime() - HEADLINE_WINDOW_MS)
    .map(({ url, title, source }) => ({ url, title, source }));
  // The week's biggest news first: most outlets, then newest.
  const extrasFrom = extrasDue
    ? [...recent]
        .sort((a, b) => (b.alsoCoveredBy?.length ?? 0) - (a.alsoCoveredBy?.length ?? 0))
        .slice(0, EXTRAS_STORIES)
        .map(input)
    : undefined;
  const groupingDue = todo.length > 0 && now.getUTCHours() % GROUPING_EVERY_HOURS === 0;
  const batchId = await writer.submit(todo.map(input), groupingDue ? headlines : [], extrasFrom);
  if (todo.length) await store.markSubmitted(todo.map((s) => s.url), batchId);
  if (extrasFrom) await store.markExtrasSubmitted(day, batchId, extrasFrom);
  return { saved, submitted: todo.length };
}

const THIN_SUMMARY_WORDS = 15;

// The summary a story goes out with: the source's own, unless it says too
// little ("This was probably inevitable.") and Claude wrote a better one.
export function bestSummary(source: string, claude: string | null): string {
  const words = source.trim() ? source.trim().split(/\s+/).length : 0;
  return words < THIN_SUMMARY_WORDS && claude ? claude : source;
}
