import { prisma } from '@/core/prisma';
import { Prisma } from '@/generated/prisma/client';
import { newestOfEach, type Extras, type Figure, type Tool } from './extras';
import { pickTrendingModel, REPEAT_AFTER_DAYS, TRENDING_MODELS_URL } from './trendingModels';
import type { ExtrasDraft, NoteStore, StoryInput, StoryNote } from './storyNotes';

// Claude's notes live on the library's Story rows: in flight while batchId is
// set and writtenAt is empty; written once writtenAt is set (the note itself may
// be empty if Claude had nothing useful to say or declined). Notes are only
// asked for stories already in the library, so every row exists.
export class PrismaNoteStore implements NoteStore {
  async pendingBatches() {
    const rows = await prisma.story.findMany({ where: { batchId: { not: null }, writtenAt: null }, select: { url: true, batchId: true } });
    const extras = await prisma.briefExtras.findMany({ where: { batchId: { not: null }, writtenAt: null }, select: { day: true, batchId: true, attempts: true, sentFrom: true } });
    const byBatch = new Map<string, string[]>();
    for (const r of rows) byBatch.set(r.batchId!, [...(byBatch.get(r.batchId!) ?? []), r.url]);
    for (const e of extras) if (!byBatch.has(e.batchId!)) byBatch.set(e.batchId!, []);
    return [...byBatch].map(([batchId, urls]) => {
      const e = extras.find((x) => x.batchId === batchId);
      return { batchId, urls, ...(e ? { extras: { day: e.day, attempts: e.attempts, sentFrom: (e.sentFrom as StoryInput[] | null) ?? [] } } : {}) };
    });
  }

  async extrasAsked(day: string) {
    const row = await prisma.briefExtras.findUnique({ where: { day }, select: { batchId: true, writtenAt: true } });
    return !!(row?.batchId || row?.writtenAt);
  }

  async markExtrasSubmitted(day: string, batchId: string, sentFrom: StoryInput[]) {
    const json = sentFrom as unknown as Prisma.InputJsonValue;
    await prisma.briefExtras.upsert({
      where: { day },
      create: { day, batchId, attempts: 1, sentFrom: json },
      update: { batchId, sentFrom: json, attempts: { increment: 1 } },
    });
  }

  async saveExtras(day: string, extras: ExtrasDraft) {
    const json = (v: unknown) => (v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue));
    await prisma.briefExtras.update({
      where: { day },
      data: { term: json(extras.term), builderTerm: json(extras.builderTerm), tool: json(extras.tool), quiz: json(extras.quiz), writtenAt: new Date() },
    });
  }

  async releaseExtras(day: string) {
    await prisma.briefExtras.update({ where: { day }, data: { batchId: null } });
  }

  async handled(urls: string[]) {
    const rows = await prisma.story.findMany({
      where: { url: { in: urls }, OR: [{ batchId: { not: null } }, { writtenAt: { not: null } }] },
      select: { url: true },
    });
    return new Set(rows.map((r) => r.url));
  }

  async attempts(urls: string[]) {
    const rows = await prisma.story.findMany({ where: { url: { in: urls } }, select: { url: true, attempts: true } });
    return new Map(rows.map((r) => [r.url, r.attempts]));
  }

  async markSubmitted(urls: string[], batchId: string) {
    await prisma.$transaction(
      urls.map((url) =>
        prisma.story.update({ where: { url }, data: { batchId, attempts: { increment: 1 } } })
      )
    );
  }

  async save(notes: StoryNote[]) {
    const writtenAt = new Date();
    await prisma.$transaction(
      notes.map((n) =>
        prisma.story.update({
          where: { url: n.url },
          data: {
            whyItMatters: n.whyItMatters,
            builderWhy: n.builderWhy ?? null,
            noteSummary: n.summary,
            figure: n.figure?.value ?? null,
            figureLabel: n.figure?.label ?? null,
            score: n.score ?? null,
            opinion: n.opinion ?? false,
            otherSide: n.otherSide ?? null,
            // Claude's filing replaces the keyword sorting; without one the keywords stay.
            ...(n.topic ? { topic: n.topic } : {}),
            ...(n.section ? { section: n.section } : {}),
            writtenAt,
          },
        })
      )
    );
  }

  async saveSameAs(pairs: { url: string; sameAs: string }[]) {
    await prisma.$transaction(
      pairs.map((p) => prisma.story.updateMany({ where: { url: p.url }, data: { sameAs: p.sameAs } }))
    );
  }

  async release(urls: string[]) {
    await prisma.story.updateMany({ where: { url: { in: urls } }, data: { batchId: null } });
  }
}

// Notes that are ready, by story URL, for filling in an issue.
export type ReadyNote = { whyItMatters: string | null; builderWhy: string | null; summary: string | null; figure: Figure | null };

export async function readyNotes(urls: string[]): Promise<Map<string, ReadyNote>> {
  if (urls.length === 0) return new Map();
  const rows = await prisma.story.findMany({
    where: { url: { in: urls }, writtenAt: { not: null } },
    select: { url: true, whyItMatters: true, builderWhy: true, noteSummary: true, figure: true, figureLabel: true },
  });
  return new Map(
    rows.map((r) => [
      r.url,
      { whyItMatters: r.whyItMatters, builderWhy: r.builderWhy, summary: r.noteSummary, figure: r.figure && r.figureLabel ? { value: r.figure, label: r.figureLabel } : null },
    ])
  );
}

const EXTRAS_FRESH_MS = 48 * 60 * 60 * 1000;

// Each box from the newest set of the last two days that has one: a reader
// whose morning comes before today's set is written, or whose day's quiz
// failed its checks, gets yesterday's. A day whose only extra so far is the
// trending model counts for that model.
export async function readyExtras(now: Date): Promise<Extras | null> {
  const rows = await prisma.briefExtras.findMany({
    where: {
      OR: [{ writtenAt: { not: null } }, { builderTool: { not: Prisma.DbNull } }],
      createdAt: { gte: new Date(now.getTime() - EXTRAS_FRESH_MS), lte: now },
    },
    orderBy: { createdAt: 'desc' },
  });
  return newestOfEach(rows.map(extrasFromRow));
}

// The day this server last found no model worth picking, so it doesn't ask
// Hugging Face again every hour that day.
let nothingToPickOn: string | null = null;

// Once a day, builders' Try This: the top trending model on Hugging Face not
// picked in the last week. Returns the model's name, or null if today has one
// already or none could be picked.
export async function refreshTrendingModel(now: Date, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const day = now.toISOString().slice(0, 10);
  if (nothingToPickOn === day) return null;
  const today = await prisma.briefExtras.findUnique({ where: { day }, select: { builderTool: true } });
  if (today?.builderTool) return null;
  const recent = await prisma.briefExtras.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - REPEAT_AFTER_DAYS * 24 * 60 * 60 * 1000) }, builderTool: { not: Prisma.DbNull } },
    select: { builderTool: true },
  });
  const res = await fetchFn(TRENDING_MODELS_URL, { headers: { 'User-Agent': 'ai-newsletter-bot/1.0' }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Hugging Face trending: HTTP ${res.status}`);
  const model = pickTrendingModel(await res.json(), recent.map((r) => (r.builderTool as Tool | null)?.name ?? ''));
  if (!model) {
    nothingToPickOn = day;
    return null;
  }
  const builderTool = model as unknown as Prisma.InputJsonValue;
  await prisma.briefExtras.upsert({ where: { day }, create: { day, builderTool }, update: { builderTool } });
  return model.name;
}

export async function extrasById(id: string): Promise<Extras | null> {
  const row = await prisma.briefExtras.findUnique({ where: { id } });
  return row?.writtenAt ? extrasFromRow(row) : null;
}

function extrasFromRow(row: { id: string; term: unknown; tool: unknown; quiz: unknown; builderTerm: unknown; builderTool: unknown }): Extras {
  return {
    id: row.id,
    term: (row.term as Extras['term']) ?? null,
    tool: (row.tool as Extras['tool']) ?? null,
    quiz: (row.quiz as Extras['quiz']) ?? null,
    builderTerm: (row.builderTerm as Extras['builderTerm']) ?? null,
    builderTool: (row.builderTool as Extras['builderTool']) ?? null,
  };
}

// Stories Claude judged to be the same news as an earlier one: url -> first report.
export async function sameAsMap(urls: string[]): Promise<Map<string, string>> {
  if (urls.length === 0) return new Map();
  const rows = await prisma.story.findMany({ where: { url: { in: urls }, sameAs: { not: null } }, select: { url: true, sameAs: true } });
  return new Map(rows.map((r) => [r.url, r.sameAs!]));
}
