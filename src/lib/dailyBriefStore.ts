import { prisma } from '@/lib/prisma';
import { dailyStories, mergeDay, type DailyStory } from './dailyBrief';
import { readyNotes } from './storyNoteStore';

const DAY_MS = 24 * 60 * 60 * 1000;

// Saves today's and yesterday's pages (UTC) from the current pool. Yesterday is
// refreshed too, so its late stories and Claude lines still make it in.
export async function saveDailyBriefs(pool: Parameters<typeof dailyStories>[0], now: Date): Promise<number> {
  const days = [now, new Date(now.getTime() - DAY_MS)].map((d) => d.toISOString().slice(0, 10));
  const notes = await readyNotes(pool.map((s) => s.url));
  let saved = 0;
  for (const day of days) {
    const fresh = dailyStories(pool, day, notes);
    if (fresh.length === 0) continue;
    const row = await prisma.dailyBrief.findUnique({ where: { day }, select: { stories: true } });
    const stories = mergeDay((row?.stories as unknown as DailyStory[] | undefined) ?? [], fresh);
    await prisma.dailyBrief.upsert({ where: { day }, create: { day, stories: stories as any }, update: { stories: stories as any } });
    saved++;
  }
  return saved;
}

export async function readDailyBrief(day: string): Promise<{ stories: DailyStory[]; previous: string | null; next: string | null } | null> {
  const row = await prisma.dailyBrief.findUnique({ where: { day } });
  if (!row) return null;
  const [previous, next] = await Promise.all([
    prisma.dailyBrief.findFirst({ where: { day: { lt: day } }, orderBy: { day: 'desc' }, select: { day: true } }),
    prisma.dailyBrief.findFirst({ where: { day: { gt: day } }, orderBy: { day: 'asc' }, select: { day: true } }),
  ]);
  return { stories: row.stories as unknown as DailyStory[], previous: previous?.day ?? null, next: next?.day ?? null };
}

export async function latestBriefDay(): Promise<string | null> {
  const row = await prisma.dailyBrief.findFirst({ orderBy: { day: 'desc' }, select: { day: true } });
  return row?.day ?? null;
}
