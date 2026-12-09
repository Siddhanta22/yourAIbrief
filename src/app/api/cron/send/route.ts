import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { isUserDue } from '@/core/deliveryTime';
import { deliverIssue } from '@/core/delivery';
import { runLifecycle } from '@/core/lifecycleSend';
import { pruneLibrary, readLibrary, refreshLibrary } from '@/core/libraryStore';
import { refreshNotes } from '@/core/storyNotes';
import { saveDailyBriefs } from '@/core/dailyBriefStore';
import { PrismaNoteStore, refreshTrendingModel } from '@/core/storyNoteStore';
import { ClaudeStoryWriter } from '@/core/claudeStoryWriter';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// A user whose last scheduled send is newer than this already has this
// period's issue. Shorter than a day so the next daily slot is always free.
const RECENT_SEND_MS = 20 * 60 * 60 * 1000;

// Meant to run hourly. Sends each confirmed subscriber their issue when it is
// their chosen hour (and day, for weekly/monthly) in their own timezone.
export async function GET(request: NextRequest) {
  // The QStash schedule sends `Authorization: Bearer <CRON_SECRET>`; ?key= also works.
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return NextResponse.json({ ok: false, error: 'Cron secret not configured' }, { status: 500 });
  }
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const key = bearer || request.nextUrl.searchParams.get('key');
  if (key !== expected) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();

  // New stories into the library first, so this hour's briefs include them.
  // A failure here still leaves everything stored earlier to send from.
  const library = await refreshLibrary(now)
    .then((added) => ({ added }))
    .catch((error) => {
      console.error('[Cron] library refresh failed:', error);
      return null;
    });

  // Builders' Try This for the day, once a day. Without it they get the plain tool.
  const trending = await refreshTrendingModel(now).catch((error) => {
    console.error('[Cron] trending model failed:', error);
    return null;
  });

  const users = await prisma.user.findMany({
    where: { isActive: true, emailVerified: { not: null }, preferredSendTime: { not: null } },
    include: { userInterests: true },
  });

  const counts = { checked: users.length, notDue: 0, alreadySent: 0, sent: 0, empty: 0, failed: 0 };

  for (const user of users) {
    // One bad row or one failed send must never stop delivery for everyone else.
    try {
      if (!isUserDue(user, now).due) {
        counts.notDue++;
        continue;
      }

      // Claim this period's send atomically, so overlapping runs (a QStash retry,
      // or a manual run) can't both send.
      const claim = await prisma.user.updateMany({
        where: {
          id: user.id,
          OR: [{ lastSentAt: null }, { lastSentAt: { lt: new Date(now.getTime() - RECENT_SEND_MS) } }],
        },
        data: { lastSentAt: now },
      });
      if (claim.count === 0) {
        counts.alreadySent++;
        continue;
      }

      let result: Awaited<ReturnType<typeof deliverIssue>> = 'failed';
      try {
        result = await deliverIssue(user, { now });
      } finally {
        // Nothing went out: release the claim so a later run can try again.
        if (result !== 'sent') {
          await prisma.user.update({ where: { id: user.id }, data: { lastSentAt: user.lastSentAt } });
        }
      }
      counts[result]++;
    } catch (error) {
      counts.failed++;
      console.error(`[Cron] user ${user.id} failed:`, error);
    }
  }

  // Welcome-week tips and check-ins with quiet readers. Never blocks the briefs above.
  const lifecycle = await runLifecycle(now).catch((error) => {
    console.error('[Cron] lifecycle failed:', error);
    return null;
  });

  // Claude's "Why it matters" lines for the next runs: save what the last batch
  // wrote, send the new stories. Skipped without an API key.
  // One pool for the notes and the daily pages: the library's last week. Images
  // stay required until the new email, so notes aren't written for stories no
  // issue would show.
  const pool = await readLibrary({ seenAfter: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), withImage: true }).catch((error) => {
    console.error('[Cron] could not load stories:', error);
    return null;
  });

  const notes = !pool
    ? 'no stories'
    : process.env.ANTHROPIC_API_KEY
    ? await refreshNotes({ pool, store: new PrismaNoteStore(), writer: new ClaudeStoryWriter(), now }).catch((error) => {
        console.error('[Cron] story notes failed:', error);
        return null;
      })
    : 'no ANTHROPIC_API_KEY';

  // The public "Today in AI" pages, from the same pool.
  const dailyPages = pool
    ? await saveDailyBriefs(pool, now).catch((error) => {
        console.error('[Cron] daily pages failed:', error);
        return null;
      })
    : null;

  const pruned = await pruneLibrary(now).catch((error) => {
    console.error('[Cron] library cleanup failed:', error);
    return null;
  });

  console.log('[Cron] run complete', counts, lifecycle, notes, { library, trending, dailyPages, pruned });
  return NextResponse.json({ ok: true, ...counts, library, trending, lifecycle, notes, dailyPages, pruned });
}
