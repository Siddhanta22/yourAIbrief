'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, CheckCircle, Loader2 } from 'lucide-react';
import { TOPICS } from '@/lib/topics';

type Length = 'quick' | 'standard' | 'deep';
type Frequency = 'daily' | 'weekly' | 'monthly';

interface Reader {
  email: string;
  isActive: boolean;
  topics: string[];
  preferredSendTime: string;
  timezone: string;
  frequency: Frequency;
  dayOfWeek: string;
  dayOfMonth: number;
  length: Length;
  extraStories: boolean;
  pausedUntil: string | null;
  unsubscribeUrl: string;
}

const LENGTHS: { id: Length; label: string; detail: string }[] = [
  { id: 'quick', label: 'Skim ⚡', detail: 'The Big One plus up to 4 stories and 3 one-liners, about 2 minutes' },
  { id: 'standard', label: 'Read ☕', detail: 'The Big One plus up to 9 stories and 5 one-liners, about 5 minutes' },
  { id: 'deep', label: 'Dive 📚', detail: 'The Big One plus up to 16 stories and 8 one-liners, about 10 minutes' },
];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const card = 'bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-700 p-6';
const heading = 'text-lg font-bold text-gray-900 dark:text-neutral-100 mb-1';
const muted = 'text-sm text-gray-500 dark:text-neutral-400';
const primary =
  'px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed';
const secondary =
  'px-4 py-2 rounded-lg border border-blue-200 dark:border-neutral-600 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-neutral-700 disabled:opacity-50';

function untilText(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function PreferencesContent() {
  const params = useSearchParams();
  const email = params?.get('email') ?? '';
  const sig = params?.get('sig') ?? '';
  const offer = params?.get('offer');
  const offerTopic = params?.get('topic') ?? '';

  const [reader, setReader] = useState<Reader | null>(null);
  const [draft, setDraft] = useState<Reader | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [offerHandled, setOfferHandled] = useState(false);

  useEffect(() => {
    if (!email || !sig) {
      setError('Open this page from the "Manage preferences" link at the bottom of any brief.');
      setLoading(false);
      return;
    }
    fetch(`/api/preferences?email=${encodeURIComponent(email)}&sig=${encodeURIComponent(sig)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!data.success) throw new Error(data.message);
        setReader(data.reader);
        setDraft(data.reader);
      })
      .catch((err) => setError(err instanceof Error && err.message ? err.message : 'Could not load your settings.'))
      .finally(() => setLoading(false));
  }, [email, sig]);

  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, sig, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'That did not save. Please try again.');
      setReader(data.reader);
      setDraft(data.reader);
      setNotice(done);
      setOfferHandled(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!reader || !draft) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className={`${card} max-w-md text-center`}>
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
          <p className="text-gray-700 dark:text-neutral-300">{error}</p>
        </div>
      </div>
    );
  }

  if (!reader.isActive) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className={`${card} max-w-md text-center`}>
          <h1 className={heading}>You’re unsubscribed</h1>
          <p className={`${muted} mb-4`}>{reader.email} isn’t getting the brief. Subscribe again to pick new settings.</p>
          <Link href="/" className={primary}>
            Subscribe again
          </Link>
        </div>
      </div>
    );
  }

  const paused = reader.pausedUntil && new Date(reader.pausedUntil).getTime() > Date.now() ? reader.pausedUntil : null;
  const set = (patch: Partial<Reader>) => setDraft({ ...draft, ...patch });
  const toggleTopic = (id: string) =>
    set({ topics: draft.topics.includes(id) ? draft.topics.filter((t) => t !== id) : [...draft.topics, id] });

  const saveAll = () =>
    save(
      {
        topics: draft.topics,
        preferredSendTime: draft.preferredSendTime,
        change: {
          length: draft.length,
          extraStories: draft.extraStories,
          frequency: draft.frequency,
          dayOfWeek: draft.dayOfWeek,
          dayOfMonth: draft.dayOfMonth,
        },
      },
      'Saved. Your next brief will use these settings.'
    );

  const offerCard = (() => {
    if (offerHandled || !offer) return null;
    if (offer === 'quick' && reader.length !== 'quick') {
      return {
        title: 'Switch to Skim ⚡?',
        body: 'The Big One plus up to 4 stories and 3 one-liners, readable in about 2 minutes.',
        actions: [{ label: 'Yes, switch to Skim', run: () => save({ change: { length: 'quick' } }, 'Done. Your briefs are now Skim ⚡') }],
      };
    }
    if (offer === 'deep' && reader.length !== 'deep') {
      return {
        title: 'Switch to Dive 📚?',
        body: 'The Big One plus up to 16 stories and 8 one-liners, for when you want everything.',
        actions: [{ label: 'Yes, switch to Dive', run: () => save({ change: { length: 'deep' } }, 'Done. Your briefs are now Dive 📚') }],
      };
    }
    if (offer === 'drop' && reader.topics.includes(offerTopic)) {
      const label = TOPICS.find((t) => t.id === offerTopic)?.label ?? offerTopic;
      return {
        title: `Drop ${label}?`,
        body: 'You’ve marked a few of these stories as not your topic. Your brief will stop including them. You can add it back any time below.',
        actions: [
          {
            label: `Yes, drop ${label}`,
            run: () => save({ topics: reader.topics.filter((t) => t !== offerTopic) }, `Done. ${label} is out of your brief.`),
          },
        ],
      };
    }
    if (offer === 'add' && TOPICS.some((t) => t.id === offerTopic) && !reader.topics.includes(offerTopic)) {
      const label = TOPICS.find((t) => t.id === offerTopic)!.label;
      return {
        title: `Add ${label}?`,
        body: 'You’ve been reading these stories anyway. Your brief will include a section for them.',
        actions: [
          { label: `Yes, add ${label}`, run: () => save({ topics: [...reader.topics, offerTopic] }, `Done. ${label} is in your brief.`) },
        ],
      };
    }
    if (offer === 'stay') {
      return {
        title: 'Keep your brief coming?',
        body: 'Tap below and we’ll keep sending it as usual.',
        actions: [
          {
            label: 'Yes, keep it coming',
            run: () => save({ change: paused ? { resume: true } : {} }, 'Great, glad you’re staying! Your brief keeps coming.'),
          },
        ],
      };
    }
    if (offer === 'weekly' && reader.frequency !== 'weekly') {
      return {
        title: 'Switch to once a week?',
        body: `One brief every ${reader.dayOfWeek} with the week’s best stories.`,
        actions: [
          {
            label: 'Yes, make it weekly',
            run: () => save({ change: { frequency: 'weekly', ...(paused ? { resume: true } : {}) } }, `Done. You’ll get one brief every ${reader.dayOfWeek}.`),
          },
        ],
      };
    }
    if (offer === 'pause' && !paused) {
      return {
        title: 'Take a break?',
        body: 'Your brief stops for a while and starts again on its own.',
        actions: [
          { label: 'Pause 2 weeks', run: () => save({ change: { pauseDays: 14 } }, 'Paused for 2 weeks.') },
          { label: 'Pause 1 month', run: () => save({ change: { pauseDays: 30 } }, 'Paused for a month.') },
        ],
      };
    }
    return null;
  })();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-5">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-900 dark:text-neutral-100">Your brief settings</h1>
          <p className={muted}>For {reader.email}</p>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300 p-4">
            <CheckCircle className="w-5 h-5 shrink-0" /> {notice}
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 p-4">
            <AlertCircle className="w-5 h-5 shrink-0" /> {error}
          </div>
        )}

        {offerCard && (
          <div className="rounded-2xl border-2 border-blue-500 bg-blue-50 dark:bg-neutral-800 p-6">
            <h2 className={heading}>{offerCard.title}</h2>
            <p className={`${muted} mb-4`}>{offerCard.body}</p>
            <div className="flex flex-wrap gap-2">
              {offerCard.actions.map((a) => (
                <button key={a.label} className={primary} disabled={busy} onClick={a.run}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {paused && (
          <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <h2 className={heading}>⏸️ Paused</h2>
              <p className={muted}>
                {new Date(paused).getTime() - Date.now() > 365 * 24 * 60 * 60 * 1000
                  ? 'We paused your brief because it went unread for a while. It stays off until you turn it back on.'
                  : `No briefs until ${untilText(paused)}. They start again on their own.`}
              </p>
            </div>
            <button className={primary} disabled={busy} onClick={() => save({ change: { resume: true } }, 'Welcome back! Your brief is on again.')}>
              Resume now
            </button>
          </div>
        )}

        <section className={card}>
          <h2 className={heading}>Topics</h2>
          <p className={`${muted} mb-4`}>Your brief leads with these.</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {TOPICS.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-gray-800 dark:text-neutral-200">
                <input type="checkbox" checked={draft.topics.includes(t.id)} onChange={() => toggleTopic(t.id)} />
                {t.label}
              </label>
            ))}
          </div>
          <label className="flex items-start gap-2 mt-5 text-gray-800 dark:text-neutral-200">
            <input type="checkbox" className="mt-1" checked={draft.extraStories} onChange={() => set({ extraStories: !draft.extraStories })} />
            <span>
              ⚡ Lightning Round
              <span className={`block ${muted}`}>Everything else worth knowing, one line each, near the end of your brief.</span>
            </span>
          </label>
        </section>

        <section className={card}>
          <h2 className={`${heading} mb-4`}>Length</h2>
          <div className="grid sm:grid-cols-3 gap-2">
            {LENGTHS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => set({ length: l.id })}
                className={`text-left rounded-xl border-2 p-3 ${
                  draft.length === l.id ? 'border-blue-600 bg-blue-50 dark:bg-neutral-700' : 'border-gray-200 dark:border-neutral-600'
                }`}
              >
                <span className="block font-semibold text-gray-900 dark:text-neutral-100">{l.label}</span>
                <span className={muted}>{l.detail}</span>
              </button>
            ))}
          </div>
        </section>

        <section className={card}>
          <h2 className={`${heading} mb-4`}>Schedule</h2>
          <div className="flex flex-wrap gap-3 items-end">
            <label className="text-sm text-gray-700 dark:text-neutral-300">
              How often
              <select
                className="block mt-1 border rounded-lg px-3 py-2 bg-white dark:bg-neutral-700"
                value={draft.frequency}
                onChange={(e) => set({ frequency: e.target.value as Frequency })}
              >
                <option value="daily">Every day</option>
                <option value="weekly">Once a week</option>
                <option value="monthly">Once a month</option>
              </select>
            </label>
            {draft.frequency === 'weekly' && (
              <label className="text-sm text-gray-700 dark:text-neutral-300">
                On
                <select
                  className="block mt-1 border rounded-lg px-3 py-2 bg-white dark:bg-neutral-700"
                  value={draft.dayOfWeek}
                  onChange={(e) => set({ dayOfWeek: e.target.value })}
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
            )}
            {draft.frequency === 'monthly' && (
              <label className="text-sm text-gray-700 dark:text-neutral-300">
                Day of the month
                <input
                  type="number"
                  min={1}
                  max={31}
                  className="block mt-1 w-24 border rounded-lg px-3 py-2 bg-white dark:bg-neutral-700"
                  value={draft.dayOfMonth}
                  onChange={(e) => set({ dayOfMonth: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })}
                />
              </label>
            )}
            <label className="text-sm text-gray-700 dark:text-neutral-300">
              At
              <input
                type="time"
                className="block mt-1 border rounded-lg px-3 py-2 bg-white dark:bg-neutral-700"
                value={draft.preferredSendTime}
                onChange={(e) => set({ preferredSendTime: e.target.value })}
              />
            </label>
          </div>
          <p className={`${muted} mt-2`}>
            Times are in {draft.timezone === 'UTC' ? 'UTC' : `${draft.timezone.split('/').pop()!.replace(/_/g, ' ')} time`}.
          </p>
        </section>

        <div className="flex justify-end">
          <button className={primary} disabled={busy} onClick={saveAll}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>

        <section className={card}>
          <h2 className={heading}>Need a break?</h2>
          <p className={`${muted} mb-4`}>Pause your brief, or leave altogether.</p>
          <div className="flex flex-wrap gap-2">
            {!paused && (
              <>
                <button className={secondary} disabled={busy} onClick={() => save({ change: { pauseDays: 14 } }, 'Paused for 2 weeks.')}>
                  Pause 2 weeks
                </button>
                <button className={secondary} disabled={busy} onClick={() => save({ change: { pauseDays: 30 } }, 'Paused for a month.')}>
                  Pause 1 month
                </button>
              </>
            )}
            <a href={reader.unsubscribeUrl} className={secondary}>
              Unsubscribe
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
