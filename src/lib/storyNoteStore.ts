import { prisma } from '@/lib/prisma';
import type { NoteStore, StoryNote } from './storyNotes';

// StoryNote rows: in flight while batchId is set and writtenAt is empty;
// written once writtenAt is set (the note itself may be empty if Claude had
// nothing useful to say or declined).
export class PrismaNoteStore implements NoteStore {
  async pendingBatches() {
    const rows = await prisma.storyNote.findMany({ where: { batchId: { not: null }, writtenAt: null }, select: { url: true, batchId: true } });
    const byBatch = new Map<string, string[]>();
    for (const r of rows) byBatch.set(r.batchId!, [...(byBatch.get(r.batchId!) ?? []), r.url]);
    return [...byBatch].map(([batchId, urls]) => ({ batchId, urls }));
  }

  async handled(urls: string[]) {
    const rows = await prisma.storyNote.findMany({
      where: { url: { in: urls }, OR: [{ batchId: { not: null } }, { writtenAt: { not: null } }] },
      select: { url: true },
    });
    return new Set(rows.map((r) => r.url));
  }

  async attempts(urls: string[]) {
    const rows = await prisma.storyNote.findMany({ where: { url: { in: urls } }, select: { url: true, attempts: true } });
    return new Map(rows.map((r) => [r.url, r.attempts]));
  }

  async markSubmitted(urls: string[], batchId: string) {
    await prisma.$transaction(
      urls.map((url) =>
        prisma.storyNote.upsert({
          where: { url },
          create: { url, batchId, attempts: 1 },
          update: { batchId, attempts: { increment: 1 } },
        })
      )
    );
  }

  async save(notes: StoryNote[]) {
    const writtenAt = new Date();
    await prisma.$transaction(
      notes.map((n) =>
        prisma.storyNote.update({ where: { url: n.url }, data: { whyItMatters: n.whyItMatters, summary: n.summary, writtenAt } })
      )
    );
  }

  async saveSameAs(pairs: { url: string; sameAs: string }[]) {
    await prisma.$transaction(
      pairs.map((p) => prisma.storyNote.upsert({ where: { url: p.url }, create: { url: p.url, sameAs: p.sameAs }, update: { sameAs: p.sameAs } }))
    );
  }

  async release(urls: string[]) {
    await prisma.storyNote.updateMany({ where: { url: { in: urls } }, data: { batchId: null } });
  }
}

// Notes that are ready, by story URL, for filling in an issue.
export async function readyNotes(urls: string[]): Promise<Map<string, { whyItMatters: string | null; summary: string | null }>> {
  if (urls.length === 0) return new Map();
  const rows = await prisma.storyNote.findMany({
    where: { url: { in: urls }, writtenAt: { not: null } },
    select: { url: true, whyItMatters: true, summary: true },
  });
  return new Map(rows.map((r) => [r.url, { whyItMatters: r.whyItMatters, summary: r.summary }]));
}

// Stories Claude judged to be the same news as an earlier one: url -> first report.
export async function sameAsMap(urls: string[]): Promise<Map<string, string>> {
  if (urls.length === 0) return new Map();
  const rows = await prisma.storyNote.findMany({ where: { url: { in: urls }, sameAs: { not: null } }, select: { url: true, sameAs: true } });
  return new Map(rows.map((r) => [r.url, r.sameAs!]));
}
