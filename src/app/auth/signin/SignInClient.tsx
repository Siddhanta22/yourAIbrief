'use client';

import React, { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Mail, Loader2 } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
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
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-blue-50 via-white to-purple-100 dark:from-neutral-900 dark:via-neutral-800 dark:to-neutral-900">
      <div className="w-full max-w-md mx-auto bg-white dark:bg-neutral-900 rounded-xl shadow-lg p-8 flex flex-col items-center">
        {sentTo ? (
          <CodeEntry email={sentTo} next={next} onChangeEmail={() => setSentTo(null)} onResend={() => requestCode(sentTo)} />
        ) : (
          <>
            <div className="mb-6 flex flex-col items-center">
              <Logo className="w-12 h-12 mb-4" />
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">Sign in to YourAIbrief</h1>
              <p className="text-neutral-600 dark:text-neutral-400 text-center">We’ll email you a 6-digit code. No password needed.</p>
            </div>
            <form onSubmit={send} className="w-full space-y-3">
              <label htmlFor="signin-email" className="sr-only">Email address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 w-5 h-5" aria-hidden="true" />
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
                  className="input-field pl-10"
                />
              </div>
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <button type="submit" disabled={busy || !email.includes('@')} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                Email me a code
              </button>
            </form>
            {googleEnabled && (
              <>
                <div className="w-full flex items-center gap-3 my-5 text-xs text-neutral-400">
                  <span className="flex-1 h-px bg-neutral-200 dark:bg-neutral-700" />or<span className="flex-1 h-px bg-neutral-200 dark:bg-neutral-700" />
                </div>
                <button
                  onClick={() => signIn('google', { callbackUrl: next })}
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-blue-50 dark:hover:bg-neutral-700 font-medium text-neutral-900 dark:text-neutral-100 transition-colors duration-200"
                >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
                  <span>Continue with Google</span>
                </button>
              </>
            )}
            <p className="mt-6 text-sm text-neutral-600 dark:text-neutral-400">
              New here?{' '}
              <Link href="/#subscribe" className="text-primary-600 dark:text-primary-400 font-medium hover:underline">
                Start your brief →
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
