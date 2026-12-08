'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';
import { STORY_TOPICS } from '@/lib/taxonomy';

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

const card = 'bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-700 p-8 max-w-md w-full text-center';
const secondary =
  'px-4 py-2.5 rounded-lg border border-blue-200 dark:border-neutral-600 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-neutral-700 disabled:opacity-50';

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
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 flex items-center justify-center p-4">
      <div className={card}>
        {state === 'sending' && <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />}

        {state === 'failed' && (
          <>
            <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
            <p className="text-gray-700 dark:text-neutral-300 mb-5">{error}</p>
            <button className={secondary} onClick={() => send()}>
              Try again
            </button>
          </>
        )}

        {state === 'saved' && (
          <>
            <div className="text-5xl mb-3">{up ? '👍' : '👎'}</div>
            <h1 className="text-2xl font-extrabold text-gray-900 dark:text-neutral-100 mb-2">
              {up ? (topic ? `Got it, more ${topic} stories like this.` : 'Got it, more stories like this.') : reason ? 'Thanks, noted.' : 'Got it, less like this. What was off?'}
            </h1>
            {title && <p className="text-sm text-gray-500 dark:text-neutral-400 mb-5">“{title}”</p>}
            {up && <p className="text-gray-700 dark:text-neutral-300">Your brief will lean toward stories like this one.</p>}
            {!up && !reason && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REASONS.map((r) => (
                  <button key={r.id} className={secondary} onClick={() => send(r.id)}>
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            {!up && reason && <p className="text-gray-700 dark:text-neutral-300">{THANKS[reason]}</p>}
            {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
            <p className="text-sm text-gray-500 dark:text-neutral-400 mt-6">You can close this tab.</p>
          </>
        )}
      </div>
    </div>
  );
}
