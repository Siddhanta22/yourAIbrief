'use client';

import { useState } from 'react';
import { Callout } from '@/components/paper/Paper';
import { LEVEL_OPTIONS } from '@/core/readerPrefs';
import { isStoryTopicId, topicLabel } from '@/core/taxonomy';
import type { OneTapAction } from '@/core/oneTap';
import { post, type Reader } from './ui';

// The one change an email offered ("Too long? Switch to Skim"), waiting for a
// tap. Security scanners open every link in an email, so the link alone never
// changes anything. Works without signing in: see oneTap.

interface Offer {
  title: string;
  body: string;
  actions: { label: string; action: OneTapAction }[];
}

function offerFor(offer: string, topic: string): Offer | null {
  const name = isStoryTopicId(topic) ? topicLabel(topic) : null;
  switch (offer) {
    case 'quick':
      return { title: 'Switch to Skim?', body: 'The Big One, up to 4 stories, plus 3 in the Lightning Round. About 2 minutes.', actions: [{ label: 'Yes, switch to Skim', action: 'quick' }] };
    case 'deep':
      return { title: 'Switch to Dive?', body: 'The Big One, up to 16 stories, plus 8 in the Lightning Round. About 10 minutes, for when you want everything.', actions: [{ label: 'Yes, switch to Dive', action: 'deep' }] };
    case 'builder':
      return { title: 'Switch to the builder version?', body: LEVEL_OPTIONS.find((l) => l.id === 'builder')!.detail, actions: [{ label: 'Yes, switch me', action: 'builder' }] };
    case 'less':
      return name
        ? { title: `Fewer ${name} stories?`, body: 'You’ve marked a few of these as not for you. They’ll sit lower in every section, and a really big one can still reach you.', actions: [{ label: 'Yes, show fewer', action: 'less' }] }
        : null;
    case 'add':
      return name ? { title: `More ${name} stories?`, body: 'You’ve been reading these anyway. They’ll move up in every section.', actions: [{ label: 'Yes, show more', action: 'add' }] } : null;
    case 'stay':
      return { title: 'Keep your brief coming?', body: 'One tap and it keeps arriving as usual.', actions: [{ label: 'Yes, keep it coming', action: 'stay' }] };
    case 'weekly':
      return { title: 'Switch to once a week?', body: 'One brief a week, with the week’s best stories.', actions: [{ label: 'Yes, make it weekly', action: 'weekly' }] };
    case 'pause':
      return {
        title: 'Take a break?',
        body: 'Your brief stops for a while, then starts again on its own.',
        actions: [
          { label: 'Pause 2 weeks', action: 'pause14' },
          { label: 'Pause a month', action: 'pause30' },
        ],
      };
    default:
      return null;
  }
}

// Signed in, an offer the reader already has is no offer.
function alreadyThere(offer: string, topic: string, r: Reader): boolean {
  switch (offer) {
    case 'quick':
    case 'deep':
      return r.length === offer;
    case 'builder':
      return r.level === 'builder';
    case 'less':
      return r.topics[topic]?.setting === 'less';
    case 'add':
      return r.topics[topic]?.setting === 'more';
    case 'weekly':
      return r.frequency === 'weekly' && r.state === 'on';
    case 'pause':
      return r.state === 'paused';
    default:
      return false;
  }
}

export function OfferBox({
  link,
  reader,
  forSomeoneElse,
  onDone,
}: {
  link: { email: string; sig: string; offer: string; topic: string };
  reader: Reader | null; // only when the signed-in reader is the one the link is for
  forSomeoneElse: boolean;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const offer = offerFor(link.offer, link.topic);
  if (!offer) return null;
  if (done) return <Callout tone="done">{done}</Callout>;
  if (reader && alreadyThere(link.offer, link.topic, reader)) return null;

  const tap = async (action: OneTapAction) => {
    setBusy(true);
    setError('');
    const res = await post<{ done: string }>('/api/preferences', { email: link.email, sig: link.sig, action, topic: link.topic || undefined });
    setBusy(false);
    if (!res.success) return setError(res.message!);
    setDone(res.done);
    onDone();
  };

  return (
    <section aria-labelledby="offer-title" className="bg-paper-2 border-t-[3px] border-accent p-6">
      <h2 id="offer-title" className="font-display font-bold text-[26px] leading-tight">
        {offer.title}
      </h2>
      <p className="font-serif text-lg leading-normal text-ink-2 mt-2">{offer.body}</p>
      {forSomeoneElse && <p className="text-[15px] text-muted mt-2 break-all">This is for the brief that goes to {link.email}.</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {offer.actions.map((a, i) => (
          <button key={a.action} type="button" disabled={busy} onClick={() => tap(a.action)} className={i === 0 ? 'btn-red' : 'btn-line'}>
            {a.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[15px] text-accent">
          {error}
        </p>
      )}
    </section>
  );
}
