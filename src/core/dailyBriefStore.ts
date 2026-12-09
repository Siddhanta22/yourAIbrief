import { prisma } from '@/core/prisma';
import { dailyStories, mergeDay, type DailyStory } from './dailyBrief';
import { readyNotes } from './storyNoteStore';
import { pickEdition } from './edition';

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

// Just a day's stories, for its share card.
export async function readDayStories(day: string): Promise<DailyStory[] | null> {
  const row = await prisma.dailyBrief.findUnique({ where: { day }, select: { stories: true } });
  return row ? (row.stories as unknown as DailyStory[]) : null;
}

export async function latestBriefDay(): Promise<string | null> {
  const row = await prisma.dailyBrief.findFirst({ orderBy: { day: 'desc' }, select: { day: true } });
  return row?.day ?? null;
}

// The edition the homepage shows (see pickEdition), with its stories.
export async function readHomeEdition(): Promise<{ day: string; stories: DailyStory[]; fillingUp: string | null; previous: string | null } | null> {
  const rows = await prisma.dailyBrief.findMany({ orderBy: { day: 'desc' }, take: 2 });
  const days = rows.map((r) => ({ day: r.day, stories: r.stories as unknown as DailyStory[] }));
  const pick = pickEdition(days);
  if (!pick) return null;
  const shown = days.find((d) => d.day === pick.day)!;
  const previous = await prisma.dailyBrief.findFirst({ where: { day: { lt: pick.day } }, orderBy: { day: 'desc' }, select: { day: true } });
  return { day: pick.day, stories: shown.stories, fillingUp: pick.fillingUp, previous: previous?.day ?? null };
}

// Every saved edition for Past editions, newest first: its day, lead headline
// and story count. Read in the database so the stories themselves stay there.
// The lead is the one the edition opens with by default (Keeping up, see
// layEdition): the first story with a picture outside Under the Hood, else the
// first outside it, else the first.
export async function listEditions(): Promise<{ day: string; lead: string | null; count: number }[]> {
  const rows = await prisma.$queryRaw<{ day: string; lead: string | null; count: number }[]>`
    SELECT "day",
      COALESCE(
        (SELECT s->>'title' FROM jsonb_array_elements("stories") WITH ORDINALITY AS e(s, i)
          WHERE COALESCE(s->>'section', '') <> 'hood' AND COALESCE(s->>'image', '') <> '' ORDER BY i LIMIT 1),
        (SELECT s->>'title' FROM jsonb_array_elements("stories") WITH ORDINALITY AS e(s, i)
          WHERE COALESCE(s->>'section', '') <> 'hood' ORDER BY i LIMIT 1),
        "stories"->0->>'title'
      ) AS "lead",
      jsonb_array_length("stories")::int AS "count"
    FROM "DailyBrief"
    WHERE jsonb_typeof("stories") = 'array'
    ORDER BY "day" DESC`;
  return rows;
}
