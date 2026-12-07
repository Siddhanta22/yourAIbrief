// "Why it matters" lines (and a summary where the source gave none), written
// by Claude ahead of the sends. Each hour: save what the last batch wrote,
// then send the stories that still need a note. Stories too new to have one
// go out with the source's own summary.

export interface StoryInput {
  url: string;
  title: string;
  source: string;
  summary: string;
}

export interface StoryNote {
  url: string;
  whyItMatters: string | null;
  summary: string | null; // only when the source had no usable summary
}

export interface Headline {
  url: string;
  title: string;
  source: string;
}

// groups: stories Claude judged to be the same news, by URL.
export type BatchOutcome = { status: 'running' } | { status: 'ended'; notes: StoryNote[]; retry: string[]; groups: string[][] };

export interface StoryWriter {
  // Notes for the stories, plus one request grouping the headlines that are the same news. Returns the batch id.
  submit(stories: StoryInput[], headlines: Headline[]): Promise<string>;
  // urls: the stories sent in that batch; known: every story URL we might hear about (for the groups)
  collect(batchId: string, urls: string[], known: string[]): Promise<BatchOutcome>;
}

export interface NoteStore {
  pendingBatches(): Promise<{ batchId: string; urls: string[] }[]>;
  handled(urls: string[]): Promise<Set<string>>; // has a note, or is being written
  attempts(urls: string[]): Promise<Map<string, number>>;
  markSubmitted(urls: string[], batchId: string): Promise<void>; // counts an attempt
  save(notes: StoryNote[]): Promise<void>;
  release(urls: string[]): Promise<void>; // free to be sent again
  saveSameAs(pairs: { url: string; sameAs: string }[]): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const NOTE_MAX_AGE_DAYS = 7;
const MAX_ATTEMPTS = 2;
const DEFAULT_LIMIT = 300;
const HEADLINE_WINDOW_MS = 2 * DAY_MS;

export async function refreshNotes(opts: {
  pool: (StoryInput & { publishedAt: Date })[];
  store: NoteStore;
  writer: StoryWriter;
  now: Date;
  limit?: number;
}): Promise<{ saved: number; submitted: number }> {
  const { store, writer, now } = opts;
  const published = new Map(opts.pool.map((s) => [s.url, new Date(s.publishedAt).getTime()]));
  let saved = 0;

  for (const { batchId, urls } of await store.pendingBatches()) {
    const outcome = await writer.collect(batchId, urls, [...published.keys()]);
    if (outcome.status === 'running') continue;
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
  if (todo.length === 0) return { saved, submitted: 0 };

  const headlines = recent
    .filter((s) => new Date(s.publishedAt).getTime() >= now.getTime() - HEADLINE_WINDOW_MS)
    .map(({ url, title, source }) => ({ url, title, source }));
  const batchId = await writer.submit(
    todo.map(({ url, title, source, summary }) => ({ url, title, source, summary })),
    headlines
  );
  await store.markSubmitted(todo.map((s) => s.url), batchId);
  return { saved, submitted: todo.length };
}

const THIN_SUMMARY_WORDS = 15;

// The summary a story goes out with: the source's own, unless it says too
// little ("This was probably inevitable.") and Claude wrote a better one.
export function bestSummary(source: string, claude: string | null): string {
  const words = source.trim() ? source.trim().split(/\s+/).length : 0;
  return words < THIN_SUMMARY_WORDS && claude ? claude : source;
}
