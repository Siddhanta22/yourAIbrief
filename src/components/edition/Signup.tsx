'use client';

import { useEffect, useState } from 'react';
import type { Length, Level } from '@/core/readerPrefs';
import { SubscriptionForm } from '@/components/forms/SubscriptionForm';

// A subscription slip, as printed in a paper: one email field. Sending it
// opens the rest of the sign-up right here.
export function SignupSlip({ level, length, big = false, id }: { level: Level; length: Length; big?: boolean; id?: string }) {
  const [email, setEmail] = useState('');
  const [open, setOpen] = useState(false);
  const field = id ? `${id}-email` : 'slip-email';

  return (
    <section id={id} aria-label="Get the brief by email" className={`scroll-mt-32 border-2 border-dashed border-ink/50 bg-paper-2 ${big ? 'p-6 sm:p-10' : 'p-5 sm:p-6'}`}>
      {open ? (
        <div className="max-w-md">
          <SubscriptionForm email={email} level={level} length={length} />
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (email.includes('@')) setOpen(true);
          }}
        >
          <h2 className={`font-display font-bold leading-tight ${big ? 'text-3xl sm:text-4xl' : 'text-2xl'}`}>
            {big ? 'Want tomorrow’s? We’ll bring it to you.' : 'Like this? Get it in your inbox, at the hour you pick.'}
          </h2>
          <p className="font-serif text-lg text-ink-2 mt-2">
            Free, and done before your coffee is. Daily, weekly or monthly, on your topics. One click to leave, no hard feelings.
          </p>
          <div className="mt-4 flex flex-col sm:flex-row gap-2 max-w-xl">
            <label htmlFor={field} className="sr-only">
              Email address
            </label>
            <input id={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={254} required className="field sm:flex-1" />
            <button type="submit" disabled={!email.includes('@')} className="btn-red">
              Start my brief
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

const DISMISSED = 'edition:start-bar-closed';

// Phones only: once the reader is past The Big One, a thin bar at the bottom
// keeps sign-up one tap away. Closing it is remembered.
export function StartBar({ after }: { after: string }) {
  const [show, setShow] = useState(false);
  const [closed, setClosed] = useState(true);

  useEffect(() => {
    setClosed(localStorage.getItem(DISMISSED) === '1');
    const lead = document.getElementById(after);
    const end = document.getElementById('subscribe');
    if (!lead) return;
    const onScroll = () => {
      const pastLead = lead.getBoundingClientRect().bottom < 0;
      const atEnd = end ? end.getBoundingClientRect().top < window.innerHeight : false;
      setShow(pastLead && !atEnd);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [after]);

  if (closed || !show) return null;
  return (
    <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-paper border-t-[3px] border-ink px-4 py-2 flex items-center gap-3">
      <p className="flex-1 text-sm text-ink-2">Like this? Get it by email, free.</p>
      <a href="#subscribe" className="btn-red min-h-10 px-4 text-sm">
        Start my brief
      </a>
      <button
        type="button"
        aria-label="Close"
        onClick={() => {
          localStorage.setItem(DISMISSED, '1');
          setClosed(true);
        }}
        className="w-10 h-10 flex items-center justify-center text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span aria-hidden="true" className="text-2xl leading-none">×</span>
      </button>
    </div>
  );
}
