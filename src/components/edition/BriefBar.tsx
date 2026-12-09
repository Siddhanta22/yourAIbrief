'use client';

import Link from 'next/link';

export interface MyBrief {
  level: 'curious' | 'builder';
  length: 'quick' | 'standard' | 'deep';
  state: 'on' | 'paused' | 'off';
  pausedUntil: string | null;
  nextBriefAt: string | null;
  timezone: string;
  latestIssueId: string | null;
}

function when(iso: string, timeZone: string): string {
  const d = new Date(iso);
  const opts = { timeZone } as const;
  const day = d.toLocaleDateString('en-US', { ...opts, weekday: 'long' });
  const time = d.toLocaleTimeString('en-US', { ...opts, hour: 'numeric', minute: '2-digit' });
  const today = new Date().toLocaleDateString('en-US', { ...opts, weekday: 'long' });
  return `${day === today ? 'today' : day} at ${time}`;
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
              {new Date(brief.pausedUntil!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: brief.timezone })}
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
