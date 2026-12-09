'use client';

import Link from 'next/link';
import { briefDay, briefWhen } from '@/core/briefTime';

export interface MyBrief {
  level: 'curious' | 'builder';
  length: 'quick' | 'standard' | 'deep';
  state: 'none' | 'on' | 'paused' | 'off';
  pausedUntil: string | null;
  nextBriefAt: string | null;
  timezone: string;
  latestIssueId: string | null;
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
              {briefDay(brief.pausedUntil!, brief.timezone)}
            </strong>
            .
          </p>
        ) : (
          brief.nextBriefAt && (
            <p className="text-ink-2">
              Your next brief: <strong className="text-ink">{briefWhen(brief.nextBriefAt, brief.timezone)}</strong>
            </p>
          )
        )}
        {brief.latestIssueId && (
          <Link href={`/newsletter/${brief.latestIssueId}`} className={link}>
            Open your latest brief
          </Link>
        )}
        <Link href="/preferences" className={link}>
          {brief.state === 'on' ? 'Your brief' : brief.state === 'off' ? 'Start it again' : 'Resume'}
        </Link>
      </div>
    </div>
  );
}
