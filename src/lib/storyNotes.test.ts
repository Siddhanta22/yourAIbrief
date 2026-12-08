import { describe, it, expect } from 'vitest';
import { bestSummary, refreshNotes, type ExtrasDraft, type Headline, type NoteStore, type StoryWriter, type StoryInput, type StoryNote } from './storyNotes';

const NOW = new Date('2026-12-07T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);
const story = (n: number, h = 1, outlets = 0) => ({
  url: `https://n.test/${n}`,
  title: `Story ${n}`,
  source: 'Reuters',
  summary: 'Source summary',
  publishedAt: hoursAgo(h),
  alsoCoveredBy: Array.from({ length: outlets }, (_, i) => ({ source: `Outlet ${i}`, url: `https://o.test/${n}/${i}` })),
});
const DRAFT: ExtrasDraft = { term: { term: 'Story', explanation: 'A story.', url: 'https://n.test/1' }, builderTerm: null, tool: null, quiz: null };

// Claude stand-in: each batch "finishes" once collected after it was submitted.
class FakeWriter implements StoryWriter {
  batches = new Map<
    string,
    { stories: StoryInput[]; headlines: Headline[]; extrasFrom?: StoryInput[]; done: boolean; retry?: string[]; groups?: string[][]; extras?: ExtrasDraft | null }
  >();
  submit = async (stories: StoryInput[], headlines: Headline[], extrasFrom?: StoryInput[]) => {
    const id = `batch-${this.batches.size + 1}`;
    this.batches.set(id, { stories, headlines, extrasFrom, done: false });
    return id;
  };
  finish(id: string, retry: string[] = [], groups: string[][] = [], extras: ExtrasDraft | null = DRAFT) {
    Object.assign(this.batches.get(id)!, { done: true, retry, groups, extras });
  }
  knownAtCollect: string[] = [];
  collect = async (id: string, _urls: string[], known: StoryInput[]) => {
    this.knownAtCollect = known.map((s) => s.url);
    const b = this.batches.get(id)!;
    if (!b.done) return { status: 'running' as const };
    const notes = b.stories.filter((s) => !b.retry!.includes(s.url)).map((s) => ({ url: s.url, whyItMatters: `Why ${s.title}`, summary: null }));
    return { status: 'ended' as const, notes, retry: b.retry!, groups: b.groups!, ...(b.extrasFrom ? { extras: b.extras } : {}) };
  };
}

class MemoryStore implements NoteStore {
  rows = new Map<string, { batchId: string | null; note?: StoryNote; attempts: number }>();
  extras = new Map<string, { batchId: string | null; attempts: number; draft?: ExtrasDraft; sentFrom?: StoryInput[] }>();
  pendingBatches = async () => {
    const byBatch = new Map<string, string[]>();
    for (const [url, r] of this.rows) if (r.batchId && !r.note) byBatch.set(r.batchId, [...(byBatch.get(r.batchId) ?? []), url]);
    for (const e of this.extras.values()) if (e.batchId && !e.draft && !byBatch.has(e.batchId)) byBatch.set(e.batchId, []);
    return [...byBatch].map(([batchId, urls]) => {
      const e = [...this.extras].find(([, x]) => x.batchId === batchId && !x.draft);
      return { batchId, urls, ...(e ? { extras: { day: e[0], attempts: e[1].attempts, sentFrom: e[1].sentFrom ?? [] } } : {}) };
    });
  };
  extrasAsked = async (day: string) => !!(this.extras.get(day)?.batchId || this.extras.get(day)?.draft);
  markExtrasSubmitted = async (day: string, batchId: string, sentFrom: StoryInput[]) => {
    this.extras.set(day, { batchId, attempts: (this.extras.get(day)?.attempts ?? 0) + 1, sentFrom });
  };
  saveExtras = async (day: string, draft: ExtrasDraft) => {
    this.extras.set(day, { ...this.extras.get(day)!, draft });
  };
  releaseExtras = async (day: string) => {
    this.extras.set(day, { ...this.extras.get(day)!, batchId: null });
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

  it('asks about the same news only every third hour, while notes still go out hourly', async () => {
    const at = (h: number) => new Date(`2026-12-07T${String(h).padStart(2, '0')}:05:00Z`);
    const headlinesAt = async (h: number) => {
      const writer = new FakeWriter();
      await refreshNotes({ pool: [story(1, 1), story(2, 2)], store: new MemoryStore(), writer, now: at(h) });
      return { notes: writer.batches.get('batch-1')!.stories.length, headlines: writer.batches.get('batch-1')!.headlines.length };
    };
    expect(await headlinesAt(13)).toEqual({ notes: 2, headlines: 0 });
    expect(await headlinesAt(14)).toEqual({ notes: 2, headlines: 0 });
    expect(await headlinesAt(15)).toEqual({ notes: 2, headlines: 2 });
    expect(await headlinesAt(0)).toEqual({ notes: 2, headlines: 2 });
  });
});

describe('refreshNotes: the day’s extras', () => {
  it('asks once a day for the term, tool and quiz, from the week’s most-covered stories', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    const pool = [story(1, 2, 0), story(2, 30, 3), story(3, 5, 1), story(4, 24 * 8, 9)];
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(writer.batches.get('batch-1')!.extrasFrom!.map((s) => s.url)).toEqual(['https://n.test/2', 'https://n.test/3', 'https://n.test/1']);

    writer.finish('batch-1');
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(store.extras.get('2026-12-07')!.draft).toEqual(DRAFT);

    // A later run the same day has nothing to ask; the next day asks again.
    await refreshNotes({ pool: [...pool, story(5)], store, writer, now: NOW });
    expect(writer.batches.get('batch-2')!.extrasFrom).toBeUndefined();
    await refreshNotes({ pool, store, writer, now: new Date('2026-12-08T00:30:00Z') });
    expect(writer.batches.get('batch-3')!.extrasFrom).toBeDefined();
  });

  it('asks for the extras even in an hour with no new stories', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    await store.markSubmitted(['https://n.test/1'], 'old');
    await store.save([{ url: 'https://n.test/1', whyItMatters: 'Done', summary: null }]);
    await refreshNotes({ pool: [story(1)], store, writer, now: NOW });
    expect(writer.batches.get('batch-1')).toMatchObject({ stories: [], extrasFrom: [expect.objectContaining({ url: 'https://n.test/1' })] });

    writer.finish('batch-1');
    await refreshNotes({ pool: [story(1)], store, writer, now: NOW });
    expect(store.extras.get('2026-12-07')!.draft).toEqual(DRAFT);
  });

  it('checks the extras against the stories they were written from, even ones gone from the pool since', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    await refreshNotes({ pool: [story(1), story(2)], store, writer, now: NOW });
    writer.finish('batch-1');
    await refreshNotes({ pool: [story(1)], store, writer, now: NOW });
    expect(writer.knownAtCollect).toEqual(['https://n.test/1', 'https://n.test/2']);
  });

  it('retries extras that failed once, then settles for none that day', async () => {
    const writer = new FakeWriter();
    const store = new MemoryStore();
    const pool = [story(1)];
    await refreshNotes({ pool, store, writer, now: NOW });
    writer.finish('batch-1', [], [], null);
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(writer.batches.get('batch-2')!.extrasFrom).toBeDefined();
    writer.finish('batch-2', [], [], null);
    await refreshNotes({ pool, store, writer, now: NOW });
    expect(store.extras.get('2026-12-07')!.draft).toEqual({ term: null, builderTerm: null, tool: null, quiz: null });
    expect(writer.batches.size).toBe(2);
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

