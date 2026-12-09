'use client';

import { useEffect, useRef, useState } from 'react';

// A 6-digit code from an email, for the account steps on Your brief
// (changing email, deleting the account). Signing in uses CodeEntry.
export function CodeField({
  label,
  submitLabel,
  danger = false,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  danger?: boolean;
  // Resolves to an error message, or null when it worked.
  onSubmit: (code: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return setError('The code is 6 digits.');
    setBusy(true);
    setError('');
    const problem = await onSubmit(code);
    setBusy(false);
    if (problem) {
      setError(problem);
      setCode('');
      input.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} className="mt-3">
      <label className="block text-[15px] text-ink-2">
        {label}
        <input
          ref={input}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-describedby={error ? 'code-error' : undefined}
          className="field mt-2 max-w-[12rem] text-2xl tracking-[0.3em] font-semibold"
          disabled={busy}
        />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className={danger ? 'btn-red' : 'btn-line'}>
          {busy ? 'Checking…' : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="link-ink text-[15px] text-muted">
          Cancel
        </button>
      </div>
      <p id="code-error" aria-live="polite" className="mt-2 min-h-5 text-sm text-accent">
        {error}
      </p>
    </form>
  );
}
