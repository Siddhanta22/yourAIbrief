'use client';

import { useEffect, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Mail, Loader2 } from 'lucide-react';

const LENGTH = 6;
const RESEND_AFTER_SEC = 30;

// Mail apps we can open straight to the inbox, by address domain.
const MAIL_APPS = [
  { name: 'Gmail', domains: ['gmail.com', 'googlemail.com'], url: 'https://mail.google.com/mail/u/0/#search/from%3Ayouraibrief.com' },
  { name: 'Outlook', domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'], url: 'https://outlook.live.com/mail/0/' },
];

function mailAppsFor(email: string) {
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  const match = MAIL_APPS.filter((a) => a.domains.includes(domain));
  return match.length > 0 ? match : MAIL_APPS;
}

interface CodeEntryProps {
  email: string;
  // Back to the email field to fix a typo.
  onChangeEmail: () => void;
  // Sends a new code; resolves to an error message, or null when sent.
  onResend: () => Promise<string | null>;
  // Where to go once signed in.
  next: string;
  heading?: string;
  // Newspaper look (sign-in page). The homepage keeps the old look until PR3b.
  paper?: boolean;
}

const OLD = {
  wrap: 'w-full text-center space-y-5',
  row: 'flex justify-center gap-2',
  icon: 'w-10 h-10 text-primary-600 mx-auto',
  heading: 'text-xl font-semibold text-neutral-900 dark:text-neutral-100',
  text: 'text-sm text-neutral-600 dark:text-neutral-400',
  strong: 'text-neutral-900 dark:text-neutral-100 break-all',
  link: 'text-primary-600 dark:text-primary-400 underline',
  box: 'w-11 h-14 sm:w-12 text-center text-2xl font-semibold rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/40 outline-hidden disabled:opacity-60',
  busy: 'mt-3 text-sm text-neutral-500 flex items-center justify-center gap-2',
  error: 'text-red-600 dark:text-red-400',
  notice: 'text-green-700 dark:text-green-400',
  app: 'px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800',
  small: 'text-xs text-neutral-500 dark:text-neutral-400',
};

const PAPER: typeof OLD = {
  wrap: 'w-full space-y-6',
  row: 'flex gap-2',
  icon: 'hidden',
  heading: 'font-display font-bold text-[34px] leading-tight text-ink',
  text: 'font-serif text-lg text-ink-2',
  strong: 'text-ink break-all',
  link: 'link-ink font-sans text-[15px] font-semibold',
  box: 'w-11 h-14 sm:w-12 text-center text-2xl font-semibold border border-ink/40 bg-paper text-ink hover:border-ink focus:border-ink focus:ring-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-60',
  busy: 'mt-3 text-sm text-muted flex items-center justify-center gap-2',
  error: 'text-accent',
  notice: 'text-good',
  app: 'btn-line min-h-10 px-4 text-sm',
  small: 'text-sm text-muted',
};

export function CodeEntry({ email, onChangeEmail, onResend, next, heading = 'Check your inbox', paper = false }: CodeEntryProps) {
  const c = paper ? PAPER : OLD;
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(Array(LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [wait, setWait] = useState(RESEND_AFTER_SEC);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const submitted = useRef(false);

  // On arrival, and after a wrong code once the boxes are enabled again.
  useEffect(() => {
    if (!busy) boxes.current[0]?.focus();
  }, [busy]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = async (code: string) => {
    if (submitted.current) return;
    submitted.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    let problem: string;
    try {
      const res = await signIn('email', { email, code, redirect: false });
      if (res?.ok && !res.error) {
        router.replace(next);
        router.refresh();
        return;
      }
      problem =
        res?.error === 'TooManyTries'
          ? 'Too many wrong tries. Send yourself a new code and try that.'
          : 'That code didn’t work. Check the newest email from us, or send a new code.';
    } catch {
      problem = 'We couldn’t reach the server. Check your connection, then try the code again.';
    }
    submitted.current = false;
    setBusy(false);
    setDigits(Array(LENGTH).fill(''));
    setError(problem);
  };

  // Fills boxes from `from` onward with whatever digits were typed or pasted.
  const fill = (from: number, typed: string) => {
    const incoming = typed.replace(/\D/g, '').slice(0, LENGTH - from).split('');
    if (incoming.length === 0) return;
    const next = [...digits];
    incoming.forEach((d, i) => (next[from + i] = d));
    setDigits(next);
    setError('');
    const end = Math.min(from + incoming.length, LENGTH - 1);
    boxes.current[end]?.focus();
    if (next.every((d) => d !== '')) submit(next.join(''));
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      const next = [...digits];
      next[i - 1] = '';
      setDigits(next);
      boxes.current[i - 1]?.focus();
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && i > 0) {
      boxes.current[i - 1]?.focus();
    } else if (e.key === 'ArrowRight' && i < LENGTH - 1) {
      boxes.current[i + 1]?.focus();
    }
  };

  const [sending, setSending] = useState(false);
  const resend = async () => {
    setError('');
    setNotice('');
    setSending(true);
    const problem = await onResend();
    setSending(false);
    if (problem) {
      setError(problem); // the button stays, to try again
      return;
    }
    setWait(RESEND_AFTER_SEC);
    setNotice('New code sent. Only the newest one works.');
    setDigits(Array(LENGTH).fill(''));
    boxes.current[0]?.focus();
  };

  return (
    <div className={c.wrap}>
      <div className="space-y-2">
        <Mail className={c.icon} aria-hidden="true" />
        <h2 className={c.heading}>{heading}</h2>
        <p className={c.text}>
          We sent a 6-digit code to <strong className={c.strong}>{email}</strong>.{' '}
          <button type="button" onClick={onChangeEmail} className={c.link}>
            Change
          </button>
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (digits.every((d) => d)) submit(digits.join(''));
        }}
      >
        <fieldset disabled={busy} className={c.row}>
          <legend className="sr-only">6-digit code</legend>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              value={d}
              onChange={(e) => (e.target.value ? fill(i, e.target.value) : setDigits(digits.map((x, j) => (j === i ? '' : x))))}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={(e) => {
                e.preventDefault();
                fill(0, e.clipboardData.getData('text'));
              }}
              onFocus={(e) => e.target.select()}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              maxLength={i === 0 ? LENGTH : 1}
              aria-label={`Digit ${i + 1}`}
              className={c.box}
            />
          ))}
        </fieldset>
        {busy && (
          <p className={c.busy}>
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Checking…
          </p>
        )}
      </form>

      <div aria-live="polite" className="min-h-5 text-sm">
        {error && <p className={c.error}>{error}</p>}
        {notice && <p className={c.notice}>{notice}</p>}
      </div>

      <div className={`flex flex-wrap gap-2 ${paper ? '' : 'justify-center'}`}>
        {mailAppsFor(email).map((app) => (
          <a
            key={app.name}
            href={app.url}
            target="_blank"
            rel="noopener noreferrer"
            className={c.app}
          >
            Open {app.name}
          </a>
        ))}
      </div>

      <p className={c.small}>
        The code works for 10 minutes. Not there? Check spam or promotions.
        <br />
        {wait > 0 ? (
          <span>You can send a new code in {wait}s.</span>
        ) : (
          <button type="button" onClick={resend} disabled={sending} className={`${c.link} disabled:opacity-50`}>
            {sending ? 'Sending…' : 'Send a new code'}
          </button>
        )}
      </p>
    </div>
  );
}
