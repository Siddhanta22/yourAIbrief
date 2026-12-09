'use client';

import Link from 'next/link';

export interface MyBrief {
  level: 'curious' | 'builder';
  length: 'quick' | 'standard' | 'deep';
  state: 'none' | 'on' | 'paused' | 'off';
  pausedUntil: string | null;
  nextBriefAt: string | null;
  timezone: string;
  latestIssueId: string | null;
}

// "today at 8:00 AM", "Tuesday at 8:00 AM" within the week, else "Dec 15 at 8:00 AM".
function when(iso: string, zone: string): string {
  // The browser may not know a zone the server does: fall back to its own.
  const timeZone = knownHere(zone) ? zone : undefined;
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  const date = (x: Date) => x.toLocaleDateString('en-CA', { timeZone });
  if (date(d) === date(new Date())) return `today at ${time}`;
  const soon = d.getTime() - Date.now() < 6 * 24 * 3600 * 1000;
  const day = d.toLocaleDateString('en-US', soon ? { timeZone, weekday: 'long' } : { timeZone, month: 'short', day: 'numeric' });
  return `${day} at ${time}`;
}

function knownHere(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

// For signed-in readers, above the edition: their own brief at a glance.
export function BriefBar({ brief }: { brief: MyBrief }) {
  const link = 'link-ink font-semibold whitespace-nowrap';
  return (
    <div className="bg-paper-2 border-b border-rule">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-[15px]">
        {brief.state === 'off' ? (
          <p className="text-ink-2">Your brief is switched off.</p>
        ) : brief.state === 'paused' ? (
          <p className="text-ink-2">
            Your brief is paused until{' '}
            <strong className="text-ink">
              {new Date(brief.pausedUntil!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: knownHere(brief.timezone) ? brief.timezone : undefined })}
            </strong>
            .
          </p>
        ) : (
          brief.nextBriefAt && (
            <p className="text-ink-2">
              Your next brief: <strong className="text-ink">{when(brief.nextBriefAt, brief.timezone)}</strong>
            </p>
          )
        )}
        {brief.latestIssueId && (
          <Link href={`/newsletter/${brief.latestIssueId}`} className={link}>
            Open your latest issue
          </Link>
        )}
        {brief.state === 'on' ? (
          <a href="/api/user/manage" className={link}>
            Settings
          </a>
        ) : (
          <a href={brief.state === 'off' ? '/dashboard' : '/api/user/manage'} className={link}>
            {brief.state === 'off' ? 'Restart it' : 'Resume'}
          </a>
        )}
      </div>
    </div>
  );
}
