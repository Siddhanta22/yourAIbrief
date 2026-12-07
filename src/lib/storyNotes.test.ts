import { describe, it, expect } from 'vitest';
import { bestSummary, refreshNotes, type Headline, type NoteStore, type StoryWriter, type StoryInput, type StoryNote } from './storyNotes';

const NOW = new Date('2026-12-07T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
const story = (n: number, h = 1) => ({ url: `https://n.test/${n}`, title: `Story ${n}`, source: 'Reuters', summary: 'Source summary', publishedAt: hoursAgo(h) });

// Claude stand-in: each batch "finishes" once collected after it was submitted.
class FakeWriter implements StoryWriter {
  batches = new Map<string, { stories: StoryInput[]; headlines: Headline[]; done: boolean; retry?: string[]; groups?: string[][] }>();
  submit = async (stories: StoryInput[], headlines: Headline[]) => {
    const id = `batch-${this.batches.size + 1}`;
    this.batches.set(id, { stories, headlines, done: false });
    return id;
  };
  finish(id: string, retry: string[] = [], groups: string[][] = []) {
    Object.assign(this.batches.get(id)!, { done: true, retry, groups });
  }
  collect = async (id: string) => {
    const b = this.batches.get(id)!;
    if (!b.done) return { status: 'running' as const };
    const notes = b.stories.filter((s) => !b.retry!.includes(s.url)).map((s) => ({ url: s.url, whyItMatters: `Why ${s.title}`, summary: null }));
    return { status: 'ended' as const, notes, retry: b.retry!, groups: b.groups! };
  };
}

class MemoryStore implements NoteStore {
  rows = new Map<string, { batchId: string | null; note?: StoryNote; attempts: number }>();
  pendingBatches = async () => {
    const byBatch = new Map<string, string[]>();
    for (const [url, r] of this.rows) if (r.batchId && !r.note) byBatch.set(r.batchId, [...(byBatch.get(r.batchId) ?? []), url]);
    return [...byBatch].map(([batchId, urls]) => ({ batchId, urls }));
  };
  handled = async (urls: string[]) => new Set(urls.filter((u) => this.rows.get(u)?.batchId || this.rows.get(u)?.note));
  attempts = async (urls: string[]) => new Map(urls.map((u) => [u, this.rows.get(u)?.attempts ?? 0]));
  markSubmitted = async (urls: string[], batchId: string) => {
    for (const u of urls) this.rows.set(u, { batchId, attempts: (this.rows.get(u)?.attempts ?? 0) + 1 });
  };
  save = async (notes: StoryNote[]) => {
    for (const n of notes) this.rows.set(n.url, { ...this.rows.get(n.url)!, note: n });
  };
  sameAs = new Map<string, string>();
  saveSameAs = async (pairs: { url: string; sameAs: string }[]) => {
    for (const p of pairs) this.sameAs.set(p.url, p.sameAs);
  };
  release = async (urls: string[]) => {
    for (const u of urls) this.rows.set(u, { ...this.rows.get(u)!, batchId: null });
  };
}

describe('refreshNotes', () => {
  it('sends new stories to be written up, and saves the notes once the batch is done', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    const pool = [story(1), story(2)];

    expect(await refreshNotes({ pool, store, writer, now: NOW })).toEqual({ saved: 0, submitted: 2 });
    expect(await refreshNotes({ pool, store, writer, now: NOW })).toEqual({ saved: 0, submitted: 0 }); // still running, nothing resent

    writer.finish('batch-1');
    expect(await refreshNotes({ pool, store, writer, now: NOW })).toEqual({ saved: 2, submitted: 0 });
    expect(store.rows.get('https://n.test/1')!.note!.whyItMatters).toBe('Why Story 1');
  });

  it('sends the newest stories first, at most a set number per run, and skips week-old ones', async () => {
    const writer = new FakeWriter();
    await refreshNotes({ pool: [story(1, 1), story(2, 3), story(3, 2), story(4, 24 * 8)], store: new MemoryStore(), writer, now: NOW, limit: 2 });
    expect(writer.batches.get('batch-1')!.stories.map((s) => s.url)).toEqual(['https://n.test/1', 'https://n.test/3']);
  });

  it('retries a story whose request failed once, then gives up on it', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    const pool = [story(1)];
    await refreshNotes({ pool, store, writer, now: NOW });
    writer.finish('batch-1', ['https://n.test/1']);
    expect(await refreshNotes({ pool, store, writer, now: NOW })).toEqual({ saved: 0, submitted: 1 });
    writer.finish('batch-2', ['https://n.test/1']);
    expect(await refreshNotes({ pool, store, writer, now: NOW })).toEqual({ saved: 0, submitted: 0 });
  });

  it('asks which recent headlines are the same news, and records each against the first report', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    const pool = [story(1, 2), story(2, 30), story(3, 5), story(4, 60)];
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(writer.batches.get('batch-1')!.headlines.map((h) => h.url)).toEqual(['https://n.test/1', 'https://n.test/3', 'https://n.test/2']); // last 48 hours

    writer.finish('batch-1', [], [['https://n.test/1', 'https://n.test/2', 'https://n.test/3']]);
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(store.sameAs).toEqual(new Map([['https://n.test/1', 'https://n.test/2'], ['https://n.test/3', 'https://n.test/2']]));
  });
});

describe('bestSummary', () => {
  it('keeps a real source summary, and uses Claude’s when the source says too little', () => {
    const real = 'Tesla said it is also dissolving the special committee it formed to handle the merger with SpaceX.';
    expect(bestSummary(real, 'Claude version.')).toBe(real);
    expect(bestSummary('This was probably inevitable.', 'SNL sent up the Senate hearing with Nvidia’s CEO.')).toBe('SNL sent up the Senate hearing with Nvidia’s CEO.');
    expect(bestSummary('', null)).toBe('');
    expect(bestSummary('Short one.', null)).toBe('Short one.');
  });
});

