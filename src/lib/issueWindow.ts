// Which stories an issue draws from: everything published since the reader's
// last brief, so daily, weekly and monthly readers each get their own period
// and nobody gets the same story twice.

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_ISSUE_MS = DAY_MS;
const AFTER_PAUSE_MS = 7 * DAY_MS;
const LONGEST_MS = 35 * DAY_MS;

export function issueWindowStart(opts: { lastSentAt: Date | null; pausedUntil: string | null; now: Date }): Date {
  const now = opts.now.getTime();
  if (!opts.lastSentAt) return new Date(now - FIRST_ISSUE_MS);
  const backFromPause = opts.pausedUntil !== null && new Date(opts.pausedUntil).getTime() <= now;
  const earliest = now - (backFromPause ? AFTER_PAUSE_MS : LONGEST_MS);
  return new Date(Math.max(opts.lastSentAt.getTime(), earliest));
}
