'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PaperNotice, NoticeTitle, NoticeText, Spinner } from '@/components/paper/Paper';
import { STORY_TOPICS } from '@/core/taxonomy';

type Reason = 'not_my_topic' | 'knew_it' | 'not_interesting' | 'low_quality';

const REASONS: { id: Reason; label: string }[] = [
  { id: 'not_my_topic', label: 'Not my topic' },
  { id: 'knew_it', label: 'Already knew it' },
  { id: 'not_interesting', label: 'Not interesting' },
  { id: 'low_quality', label: 'Clickbait / low quality' },
];

const THANKS: Record<Reason, string> = {
  not_my_topic: 'Noted. You’ll see fewer stories like this.',
  knew_it: 'Fair enough. We’ll try to be quicker next time.',
  not_interesting: 'Noted. We’ll aim for better ones.',
  low_quality: 'Thanks for flagging it. When enough readers do, that outlet drops down for everyone.',
};

// Older issues filed stories under topics that no longer exist: no name for those.
const topicName = (id: string) => STORY_TOPICS.find((t) => t.id === id)?.label ?? null;


// Opened from 👍 / 👎 under a story. The vote is sent from here (not by the link
// itself), so mail scanners that open every link don't vote.
export default function FeedbackContent() {
  const params = useSearchParams();
  const link = { n: params?.get('n') ?? '', u: params?.get('u') ?? '', v: params?.get('v') ?? '', sig: params?.get('sig') ?? '' };
  const key = JSON.stringify(link);

  const [state, setState] = useState<'sending' | 'saved' | 'failed'>('sending');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const [error, setError] = useState('');

  const send = useCallback(
    async (withReason?: Reason) => {
      setError('');
      if (!withReason) setState('sending');
      try {
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...JSON.parse(key), ...(withReason ? { reason: withReason } : {}) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.message || 'That didn’t go through.');
        setTitle(data.title);
        setTopic(typeof data.topic === 'string' ? topicName(data.topic) : null);
        if (withReason) setReason(withReason);
        setState('saved');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That didn’t go through.');
        if (!withReason) setState('failed');
      }
    },
    [key]
  );

  useEffect(() => {
    send();
  }, [send]);

  const up = link.v === 'up';

  return (
    <PaperNotice>
      {state === 'sending' && <Spinner label="Saving your vote…" />}

      {state === 'failed' && (
        <>
          <NoticeTitle>That didn’t go through.</NoticeTitle>
          <NoticeText>{error}</NoticeText>
          <button className="btn-line mt-6" onClick={() => send()}>
            Try again
          </button>
        </>
      )}

      {state === 'saved' && (
        <>
          <p className="text-sm font-semibold text-accent mb-2">{up ? 'More like this' : 'Less like this'}</p>
          <NoticeTitle>
            {up ? (topic ? `Got it, more ${topic} stories like this.` : 'Got it, more stories like this.') : reason ? 'Thanks, noted.' : 'Got it. What was off?'}
          </NoticeTitle>
          {title && <p className="font-serif italic text-lg text-muted mt-3">“{title}”</p>}
          {up && <NoticeText>Your brief will lean toward stories like this one.</NoticeText>}
          {!up && !reason && (
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {REASONS.map((r) => (
                <button key={r.id} className="btn-line" onClick={() => send(r.id)}>
                  {r.label}
                </button>
              ))}
            </div>
          )}
          {!up && reason && <NoticeText>{THANKS[reason]}</NoticeText>}
          {error && <p role="alert" className="text-[15px] text-accent mt-4">{error}</p>}
          <p className="text-sm text-muted mt-8">You can close this tab.</p>
        </>
      )}
    </PaperNotice>
  );
}
