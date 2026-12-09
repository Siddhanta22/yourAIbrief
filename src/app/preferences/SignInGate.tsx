'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CodeEntry } from '@/components/auth/CodeEntry';
import { post } from './ui';

// Your brief is private: a forwarded email shouldn't show a friend your
// settings. A device that isn't signed in gets a code at the address the
// email link was for, and then stays signed in.
// quiet: another red button (an email's offer) is already on the screen.
export function SignInGate({ email, next, quiet = false }: { email: string | null; next: string; quiet?: boolean }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const res = await post('/api/auth/request-code', { email });
    return res.success ? null : res.message!;
  };

  if (email && sent) {
    return (
      <CodeEntry
        email={email}
        heading="Check your inbox"
        next={next}
        onResend={send}
        onChangeEmail={() => router.push('/auth/signin?callbackUrl=%2Fpreferences')}
      />
    );
  }

  return (
    <div>
      <h1 className="font-display font-bold text-[34px] leading-[1.08] tracking-[-0.015em] text-balance">Sign in to see your brief</h1>
      {email ? (
        <>
          <p className="font-serif text-lg leading-relaxed text-ink-2 mt-3">
            Your settings are yours alone, so we check it’s you first. We’ll email a 6-digit code to{' '}
            <strong className="text-ink break-all">{email}</strong>.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              const problem = await send();
              setBusy(false);
              if (problem) setError(problem);
              else setSent(true);
            }}
            className={`${quiet ? 'btn-line' : 'btn-red'} mt-6`}
          >
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
          {error && (
            <p role="alert" className="mt-3 text-[15px] text-accent">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="font-serif text-lg leading-relaxed text-ink-2 mt-3">Sign in with your email and we’ll take you straight to your settings.</p>
          <Link href="/auth/signin?callbackUrl=%2Fpreferences" className="btn-red mt-6">
            Sign in
          </Link>
        </>
      )}
      <p className="mt-6 text-sm text-muted">Once you’re in, this device stays signed in for 30 days.</p>
    </div>
  );
}
