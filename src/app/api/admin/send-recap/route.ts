import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { StoryTally, readerRecap } from '@/core/recap';
import { renderRecapEmail } from '@/core/recapEmail';
import { SimpleEmailService } from '@/core/simple-email';
import { isPaused } from '@/core/readerPrefs';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const RECAP_SENT = 'recap_sent';
const PAGE = 500;

// Sends "Your year in AI" to every eligible reader, a batch per call.
//   GET /api/admin/send-recap?dryRun=1          who would get one, sends nothing
//   GET /api/admin/send-recap?limit=50          sends up to 50; call again until remaining is 0
// Auth: `Authorization: Bearer <CRON_SECRET>` (or ?key=). Each reader gets at most one recap a year.
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return NextResponse.json({ ok: false, error: 'Cron secret not configured' }, { status: 500 });
  const params = request.nextUrl.searchParams;
  const key = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] || params.get('key');
  if (key !== expected) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const now = new Date();
  const year = Number(params.get('year')) || now.getUTCFullYear();
  const dryRun = params.get('dryRun') === '1';
  const limit = Math.min(Math.max(Number(params.get('limit')) || 50, 1), 200);
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));

  // The year's biggest stories, counted across every brief sent this year.
  const tally = new StoryTally(year);
  for (let cursor: string | undefined; ; ) {
    const page = await prisma.newsletter.findMany({
      where: { publishedAt: { gte: yearStart, lt: yearEnd } },
      select: { id: true, publishedAt: true, sections: true },
      orderBy: { id: 'asc' },
      take: PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    tally.add(page);
    if (page.length < PAGE) break;
    cursor = page[page.length - 1].id;
  }
  const stories = tally.top(5);

  const alreadySent = new Set(
    (
      await prisma.userAnalytics.findMany({
        where: { eventType: RECAP_SENT, eventData: { path: ['year'], equals: year } },
        select: { userId: true },
      })
    ).map((e) => e.userId)
  );
  const readers = (
    await prisma.user.findMany({
      where: { isActive: true, emailVerified: { not: null } },
      select: { id: true, email: true, name: true, createdAt: true, preferences: true },
      orderBy: { createdAt: 'asc' },
    })
  ).filter((u) => !alreadySent.has(u.id) && !isPaused(u.preferences, now));

  const email = new SimpleEmailService();
  let sent = 0;
  let notEligible = 0;
  let failed = 0;
  let looked = 0;
  const preview: { email: string; briefs: number; linksOpened: number; topTopic: string | null }[] = [];

  for (const reader of readers) {
    if (!dryRun && sent >= limit) break;
    looked += 1;
    const issues = await prisma.newsletter.findMany({
      where: { publishedAt: { gte: yearStart, lt: yearEnd }, subscriptions: { some: { userId: reader.id } } },
      select: { publishedAt: true, sections: true, analytics: { select: { clicks: true } } },
    });
    const recap = readerRecap({
      year,
      now,
      joinedAt: reader.createdAt,
      issues: issues.map((i) => ({ publishedAt: i.publishedAt, sections: i.sections, clicks: i.analytics[0]?.clicks ?? 0 })),
    });
    if (!recap) {
      notEligible += 1;
      continue;
    }
    if (dryRun) {
      if (preview.length < 20) preview.push({ email: reader.email, ...recap });
      sent += 1;
      continue;
    }
    try {
      await email.sendNewsletter(reader.email, renderRecapEmail(recap, stories, { baseUrl, recipient: reader }));
      await prisma.userAnalytics.create({ data: { userId: reader.id, eventType: RECAP_SENT, eventData: { ...recap } } });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error(`[Recap] failed for ${reader.id}:`, error);
    }
  }

  return NextResponse.json({
    ok: true,
    year,
    dryRun,
    [dryRun ? 'wouldSend' : 'sent']: sent,
    notEligible,
    failed,
    remaining: dryRun ? 0 : readers.length - looked,
    topStories: stories,
    ...(dryRun ? { preview } : {}),
  });
}
