'use client';

import { useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { CodeField } from './CodeField';
import { post, ui, type Reader } from './ui';

// Your details (name and email) and, at the very bottom, deleting the account.

export function Details({ reader, saveName, onEmailChanged }: { reader: Reader; saveName: (name: string) => void; onEmailChanged: () => void }) {
  const [name, setName] = useState(reader.name ?? '');
  const commit = () => {
    if (name.trim() !== (reader.name ?? '')) saveName(name.trim());
  };

  return (
    <section className={ui.section} aria-labelledby="details">
      <h2 id="details" className={ui.label}>
        Your details
      </h2>
      <div className="mt-4 grid sm:grid-cols-2 gap-6">
        <label className={ui.fieldLabel}>
          Your name
          <span className="font-normal text-muted"> (so we can say hello)</span>
          <input
            type="text"
            maxLength={100}
            autoComplete="given-name"
            className="field mt-2 font-normal"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), e.preventDefault())}
          />
        </label>
        <EmailRow email={reader.email} onChanged={onEmailChanged} />
      </div>
    </section>
  );
}

type EmailStep = { at: 'idle' } | { at: 'enter' } | { at: 'current'; to: string } | { at: 'new'; to: string } | { at: 'done'; from: string; to: string };

// Two codes: one to the address the brief goes to now (so a session left open
// isn't enough), then one to the new address (so a typo can't lose the brief).
function EmailRow({ email, onChanged }: { email: string; onChanged: () => void }) {
  const { update } = useSession();
  const [step, setStep] = useState<EmailStep>({ at: 'idle' });
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = () => (setStep({ at: 'idle' }), setError(''), setTo(''));

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await post<{ sentTo: string }>('/api/user/account/email', { step: 'start', newEmail: to });
    setBusy(false);
    if (!res.success) return setError(res.message!);
    setStep({ at: 'current', to: to.trim().toLowerCase() });
  };

  return (
    <div>
      <p className={ui.fieldLabel}>Your email</p>
      <p className="mt-2 min-h-11 flex flex-wrap items-center gap-x-4 text-ink">
        <span className="break-all">{email}</span>
        {step.at === 'idle' && (
          <button type="button" onClick={() => setStep({ at: 'enter' })} className={ui.link}>
            Change
          </button>
        )}
      </p>

      {step.at === 'enter' && (
        <form onSubmit={start} className="mt-3">
          <label className="block text-[15px] text-ink-2">
            Where should your brief go instead?
            <input
              type="email"
              required
              autoFocus
              autoComplete="email"
              maxLength={254}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="field mt-2"
              placeholder="you@example.com"
            />
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy} className="btn-line">
              {busy ? 'Sending…' : 'Send a code'}
            </button>
            <button type="button" onClick={cancel} className="link-ink text-[15px] text-muted">
              Cancel
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-accent">
              {error}
            </p>
          )}
        </form>
      )}

      {step.at === 'current' && (
        <CodeField
          label={`First, it’s you? Enter the code we sent to ${email}.`}
          submitLabel="Confirm"
          onCancel={cancel}
          onSubmit={async (code) => {
            const res = await post('/api/user/account/email', { step: 'current', newEmail: step.to, code });
            if (!res.success) return res.message!;
            setStep({ at: 'new', to: step.to });
            return null;
          }}
        />
      )}

      {step.at === 'new' && (
        <CodeField
          key="new"
          label={`Now the code we just sent to ${step.to}.`}
          submitLabel="Move my brief"
          onCancel={cancel}
          onSubmit={async (code) => {
            const res = await post('/api/user/account/email', { step: 'new', newEmail: step.to, code });
            if (!res.success) return res.message!;
            setStep({ at: 'done', from: email, to: step.to });
            onChanged();
            await update(); // the menu shows the new address
            return null;
          }}
        />
      )}

      {step.at === 'done' && (
        <p role="status" className="mt-2 text-[15px] text-good">
          Done. Your brief goes to {step.to} from now on. We’ve let {step.from} know.
        </p>
      )}
    </div>
  );
}

type DeleteStep = 'idle' | 'sure' | 'code';

export function DeleteAccount({ email }: { email: string }) {
  const [step, setStep] = useState<DeleteStep>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (step === 'idle') {
    return (
      <p className="mt-16 text-center">
        <button type="button" onClick={() => setStep('sure')} className="link-ink text-sm text-muted">
          Delete my account
        </button>
      </p>
    );
  }

  return (
    <section className="mt-16 border-t border-rule pt-6" aria-labelledby="delete">
      <h2 id="delete" className="font-display font-bold text-2xl">
        Delete your account?
      </h2>
      <p className="font-serif text-lg leading-normal text-ink-2 mt-2">
        This erases your account, your settings and the record of every brief we’ve sent you. It can’t be undone. If you only want fewer emails, a pause or
        unsubscribing keeps things simple.
      </p>
      {step === 'sure' ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={busy}
              className="btn-line"
              onClick={async () => {
                setBusy(true);
                setError('');
                const res = await post('/api/user/account/delete', { step: 'start' });
                setBusy(false);
                if (!res.success) return setError(res.message!);
                setStep('code');
              }}
            >
              {busy ? 'Sending…' : 'Email me a code to confirm'}
            </button>
            <button type="button" onClick={() => setStep('idle')} className="link-ink text-[15px] text-muted">
              Keep my account
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-accent">
              {error}
            </p>
          )}
        </>
      ) : (
        <CodeField
          label={`Enter the code we sent to ${email}.`}
          submitLabel="Delete everything"
          danger
          onCancel={() => setStep('idle')}
          onSubmit={async (code) => {
            const res = await post('/api/user/account/delete', { step: 'confirm', code });
            if (!res.success) return res.message!;
            await signOut({ callbackUrl: '/goodbye' });
            return null;
          }}
        />
      )}
    </section>
  );
}
