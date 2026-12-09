"use client";
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { PaperNotice, NoticeTitle, NoticeText, Callout, Spinner } from '@/components/paper/Paper';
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
  const [email, setEmail] = useState('');
  // Signature from the email's unsubscribe link; the server rejects requests without it.
  const sig = searchParams?.get('sig') ?? '';
  const [reason, setReason] = useState('');
  const [otherReason, setOtherReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [breakTaken, setBreakTaken] = useState('');
  const [breakBusy, setBreakBusy] = useState(false);

  // Gentler alternatives to leaving, offered only from a signed email link.
  const takeBreak = async (change: Record<string, unknown>, done: (reader: { dayOfWeek: string }) => string) => {
    setError('');
    setBreakBusy(true);
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, sig, change }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'That didn’t go through. Try again in a minute.');
      setBreakTaken(done(data.reader));
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : 'That didn’t go through. Try again in a minute.');
    } finally {
      setBreakBusy(false);
    }
  };

  // Pre-fill the email from the link. A signed link may also say whether that
  // address is already unsubscribed; nothing is looked up without one.
  useEffect(() => {
    const emailParam = searchParams?.get('email');
    if (!emailParam) return;
    setEmail(emailParam);
    if (!sig) return;

    setIsChecking(true);
    fetch(`/api/preferences?email=${encodeURIComponent(emailParam)}&sig=${encodeURIComponent(sig)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.reader && !data.reader.isActive) setSubmitted(true);
      })
      .catch(() => {})
      .finally(() => setIsChecking(false));
  }, [searchParams, sig]);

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
        <NoticeTitle>Done.</NoticeTitle>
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
            {[
              { label: 'Pause 2 weeks', change: { pauseDays: 14 }, done: () => 'Your brief is paused for 2 weeks. It starts again on its own after that.' },
              { label: 'Pause 1 month', change: { pauseDays: 30 }, done: () => 'Your brief is paused for a month. It starts again on its own after that.' },
              { label: 'Switch to weekly', change: { frequency: 'weekly' }, done: (r: { dayOfWeek: string }) => `You'll now get one brief a week, on ${r.dayOfWeek}s.` },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                disabled={breakBusy || isSubmitting}
                onClick={() => takeBreak(option.change, option.done)}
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
          {isChecking && <p className="mt-2"><Spinner label="Checking your subscription…" /></p>}
        </div>

        <div>
          <label htmlFor="unsub-reason" className={label}>
            Why are you leaving? <span className="font-normal text-muted">(optional)</span>
          </label>
          <select id="unsub-reason" className="field" value={reason} onChange={e => setReason(e.target.value)} disabled={isSubmitting || isChecking}>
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
              disabled={isSubmitting || isChecking}
            />
          )}
        </div>

        {error && <Callout tone="error">{error}</Callout>}

        <button type="submit" disabled={isSubmitting || isChecking} className="btn-red w-full">
          {isSubmitting ? 'Unsubscribing…' : 'Unsubscribe'}
        </button>

        <p className="text-center text-[15px] text-muted">
          Changed your mind? <Link href="/" className="link-ink">Back to the homepage</Link>
        </p>
      </form>
    </PaperNotice>
  );
}
