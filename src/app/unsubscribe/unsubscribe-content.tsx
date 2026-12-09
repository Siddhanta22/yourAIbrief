"use client";
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PaperNotice, NoticeTitle, NoticeText, Callout } from '@/components/paper/Paper';
import Link from 'next/link';

const REASONS = [
  'Too many emails',
  'Not relevant to me',
  'I get my AI news elsewhere',
  'Taking a break',
  'Other',
];

export default function UnsubscribePage() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(() => searchParams?.get('email') ?? ''); // pre-filled from the link
  // Signature from the email's unsubscribe link; the server rejects requests without it.
  const sig = searchParams?.get('sig') ?? '';
  const [reason, setReason] = useState('');
  const [otherReason, setOtherReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [breakTaken, setBreakTaken] = useState('');
  const [breakBusy, setBreakBusy] = useState(false);

  // Gentler alternatives to leaving, offered only from a signed email link.
  // Each is one of the email's one-tap buttons, so no sign-in is needed.
  const takeBreak = async (action: 'pause14' | 'pause30' | 'weekly') => {
    setError('');
    setBreakBusy(true);
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, sig, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) return setSubmitted(true); // already unsubscribed: nothing to pause
      if (!res.ok || !data.success) throw new Error(data.message || 'That didn’t go through. Try again in a minute.');
      setBreakTaken(data.done);
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'That didn’t go through. Try again in a minute.');
    } finally {
      setBreakBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    

    setIsSubmitting(true);
    
    try {
      const finalReason = (reason === 'Other' ? otherReason.trim() : reason) || 'not given';
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, sig, reason: finalReason }),
      });

      if (!res.ok) {
        // The server's own words when it has them (an expired link, say); never a status code.
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'That didn’t go through. Try again in a minute.');
      }

      const data = await res.json();
      
      if (data.success) {
        setSubmitted(true);
        // Clear localStorage if user was logged in
        try {
          const storedEmail = localStorage.getItem('subscribedEmail');
          if (storedEmail === email) {
            localStorage.removeItem('subscribedEmail');
            localStorage.removeItem('userData');
          }
        } catch {}
      } else {
        setError(data.message || 'That didn’t go through. Try again in a minute.');
      }
    } catch (err) {
      console.error('Unsubscribe error:', err);
      // A dropped connection throws a TypeError ("Failed to fetch"): not for readers.
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'That didn’t go through. Try again in a minute.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (breakTaken) {
    return (
      <PaperNotice>
        <NoticeTitle>You’re staying. Nice.</NoticeTitle>
        <NoticeText>{breakTaken}</NoticeText>
        <Link href="/" className="btn-line mt-8">Back to the homepage</Link>
      </PaperNotice>
    );
  }

  if (submitted) {
    return (
      <PaperNotice>
        <NoticeTitle>You’ve been unsubscribed.</NoticeTitle>
        <NoticeText>No more emails from us, and no hard feelings.</NoticeText>
        <NoticeText className="text-base text-muted">Changed your mind? Start a new brief any time.</NoticeText>
        <Link href="/" className="btn-line mt-8">Back to the homepage</Link>
      </PaperNotice>
    );
  }

  const label = 'block text-[15px] font-semibold text-ink mb-1.5';

  return (
    <PaperNotice>
      <NoticeTitle>Unsubscribe</NoticeTitle>
      <NoticeText>Sorry to see you go. If it’s too much, a break or a weekly brief might suit you better.</NoticeText>

      {sig && (
        <section className="mt-8 bg-paper-2 p-5">
          <h2 className="font-display font-bold text-xl">Taking a break instead?</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                { label: 'Pause 2 weeks', action: 'pause14' },
                { label: 'Pause a month', action: 'pause30' },
                { label: 'Switch to weekly', action: 'weekly' },
              ] as const
            ).map((option) => (
              <button
                key={option.label}
                type="button"
                disabled={breakBusy || isSubmitting}
                onClick={() => takeBreak(option.action)}
                className="btn-line bg-paper"
              >
                {option.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <div>
          <label htmlFor="unsub-email" className={label}>Your email</label>
          <input
            id="unsub-email"
            type="email"
            className="field"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            readOnly={!!sig}
            disabled={isSubmitting}
          />
          {!sig && (
            <p className="mt-2 text-sm text-muted">
              Use the unsubscribe link at the bottom of any email from us, or sign in first and unsubscribe here.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="unsub-reason" className={label}>
            Why are you leaving? <span className="font-normal text-muted">(optional)</span>
          </label>
          <select id="unsub-reason" className="field" value={reason} onChange={e => setReason(e.target.value)} disabled={isSubmitting}>
            <option value="">Prefer not to say</option>
            {REASONS.map(r => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          {reason === 'Other' && (
            <input
              type="text"
              aria-label="Your reason"
              className="field mt-2"
              placeholder="Tell us in a few words"
              value={otherReason}
              onChange={e => setOtherReason(e.target.value)}
              disabled={isSubmitting}
            />
          )}
        </div>

        {error && <Callout tone="error">{error}</Callout>}

        <button type="submit" disabled={isSubmitting} className="btn-red w-full">
          {isSubmitting ? 'Unsubscribing…' : 'Unsubscribe'}
        </button>

        <p className="text-center text-[15px] text-muted">
          Changed your mind? <Link href="/" className="link-ink">Back to the homepage</Link>
        </p>
      </form>
    </PaperNotice>
  );
}
