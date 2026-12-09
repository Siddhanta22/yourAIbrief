'use client';

import React, { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { PaperNotice, NoticeTitle, NoticeText } from '@/components/paper/Paper';
import { CodeEntry } from '@/components/auth/CodeEntry';

// Only pages on this site, so a crafted link can't send people elsewhere after
// signing in. Browsers read "/\\evil.com" as "//evil.com", so parse, don't pattern-match.
function safeNext(raw: string | null): string {
  if (!raw) return '/dashboard';
  try {
    const here = window.location.origin;
    const url = new URL(raw, here);
    return url.origin === here ? `${url.pathname}${url.search}${url.hash}` : '/dashboard';
  } catch {
    return '/dashboard';
  }
}

async function requestCode(email: string): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/request-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return data.message || 'We couldn’t send your code just now. Please try again in a minute.';
  } catch {
    return 'We couldn’t reach the server. Check your connection and try again.';
  }
}

export default function SignInClient({ googleEnabled }: { googleEnabled: boolean }) {
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get('callbackUrl'));
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const address = email.trim().toLowerCase();
    const problem = await requestCode(address);
    setBusy(false);
    if (problem) setError(problem);
    else setSentTo(address);
  };

  return (
    <PaperNotice>
      {sentTo ? (
        <CodeEntry paper email={sentTo} next={next} onChangeEmail={() => setSentTo(null)} onResend={() => requestCode(sentTo)} />
      ) : (
        <>
          <NoticeTitle>Sign in</NoticeTitle>
          <NoticeText>We’ll email you a 6-digit code. No password needed.</NoticeText>
          <form onSubmit={send} className="mt-8 space-y-4">
            <div>
              <label htmlFor="signin-email" className="block text-[15px] font-semibold text-ink mb-1.5">
                Your email
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                maxLength={254}
                required
                autoFocus
                className="field"
              />
            </div>
            {error && <p role="alert" className="text-[15px] text-accent">{error}</p>}
            <button type="submit" disabled={busy || !email.includes('@')} className="btn-red w-full">
              {busy ? 'Sending…' : 'Email me a code'}
            </button>
          </form>
          {googleEnabled && (
            <>
              <div className="flex items-center gap-3 my-6 text-sm text-muted">
                <span className="flex-1 h-px bg-rule" />or<span className="flex-1 h-px bg-rule" />
              </div>
              <button onClick={() => signIn('google', { callbackUrl: next })} className="btn-line w-full">
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Continue with Google
              </button>
            </>
          )}
          <p className="mt-8 text-[15px] text-muted">
            New here?{' '}
            <Link href="/#subscribe" className="link-ink font-semibold">
              Start your brief
            </Link>
          </p>
        </>
      )}
    </PaperNotice>
  );
}
