'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';

interface Question {
  question: string;
  choices: string[];
  answered: { choice: number; answer: number; correct: boolean; explanation: string; readUrl: string } | null;
}

interface QuizState {
  questions: Question[];
  result: { score: number; outOf: number; betterThan: number | null } | null;
}

const LETTERS = ['A', 'B', 'C'];
const card = 'bg-white dark:bg-neutral-800 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-700 p-8 max-w-md w-full';
const choiceButton =
  'w-full text-left px-4 py-3 rounded-lg border border-blue-200 dark:border-neutral-600 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-neutral-700 disabled:opacity-50';
const pickedButton = `${choiceButton} ring-2 ring-blue-500 bg-blue-50 dark:bg-neutral-700`;

function cheer(score: number, outOf: number): string {
  if (score === outOf) return 'Perfect score. You really do read the brief.';
  if (score === 0) return 'Tough week. The stories are a tap away for next time.';
  return 'Not bad at all.';
}

// Opened from an answer in the email's quiz box. The tapped choice is shown
// picked, and only the reader's tap here sends it: mail scanners open every
// link, and some run the page's scripts too, so nothing is sent on arrival.
export default function QuizContent() {
  const params = useSearchParams();
  const link = { n: params?.get('n') ?? '', x: params?.get('x') ?? '', sig: params?.get('sig') ?? '' };
  const key = JSON.stringify(link);
  const tapped = params?.get('q') !== null && params?.get('a') !== null ? { q: Number(params?.get('q')), a: Number(params?.get('a')) } : null;

  const [state, setState] = useState<QuizState | null>(null);
  const [last, setLast] = useState<number | null>(null); // the question just answered
  const valid = tapped && tapped.q >= 0 && tapped.q <= 2 && tapped.a >= 0 && tapped.a <= 2 ? tapped : null;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (answer?: { q: number; a: number }) => {
      setError('');
      setBusy(true);
      try {
        const res = answer
          ? await fetch('/api/quiz', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...JSON.parse(key), ...answer }),
            })
          : await fetch(`/api/quiz?${new URLSearchParams(JSON.parse(key))}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.message || 'That didn’t go through.');
        setState({ questions: data.questions, result: data.result });
        if (answer) setLast(answer.q);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That didn’t go through.');
      } finally {
        setBusy(false);
      }
    },
    [key]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!state) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 flex items-center justify-center p-4">
        <div className={`${card} text-center`}>
          {error ? (
            <>
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
              <p className="text-gray-700 dark:text-neutral-300 mb-5">{error}</p>
              <button className={choiceButton} onClick={() => load()}>
                Try again
              </button>
            </>
          ) : (
            <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
          )}
        </div>
      </div>
    );
  }

  // Arriving from the email: the tapped question comes first if still open,
  // with the reader's pick shown, waiting for their confirming tap.
  const arrived = last === null && valid && !state.questions[valid.q]?.answered ? valid : null;
  const shown = last ?? (valid && state.questions[valid.q]?.answered ? valid.q : null);
  const just = shown !== null ? state.questions[shown] : null;
  const nextIndex = arrived ? arrived.q : state.questions.findIndex((q) => !q.answered);
  const next = nextIndex >= 0 ? state.questions[nextIndex] : null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 flex items-center justify-center p-4">
      <div className={card}>
        <p className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-4">🧠 Quiz time</p>

        {just?.answered && (
          <div className="mb-6">
            <div className="text-4xl mb-2">{just.answered.correct ? '✅' : '❌'}</div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-neutral-100 mb-1">{just.answered.correct ? 'Right!' : 'Not quite.'}</h1>
            <p className="text-sm text-gray-500 dark:text-neutral-400 mb-2">{just.question}</p>
            <p className="text-gray-700 dark:text-neutral-300 mb-2">
              The answer: <strong>{just.choices[just.answered.answer]}</strong>. {just.answered.explanation}
            </p>
            <a href={just.answered.readUrl} className="text-blue-600 dark:text-blue-400 font-semibold">
              Read the story →
            </a>
          </div>
        )}

        {next && (
          <div>
            <p className="text-sm text-gray-500 dark:text-neutral-400 mb-1">
              Question {nextIndex + 1} of {state.questions.length}
            </p>
            <h2 className="text-lg font-bold text-gray-900 dark:text-neutral-100 mb-3">{next.question}</h2>
            {arrived && <p className="text-sm text-gray-500 dark:text-neutral-400 mb-3">Tap your answer to lock it in.</p>}
            <div className="grid gap-2">
              {next.choices.map((c, j) => (
                <button key={j} className={arrived?.a === j ? pickedButton : choiceButton} disabled={busy} onClick={() => load({ q: nextIndex, a: j })}>
                  {LETTERS[j]}) {c}
                </button>
              ))}
            </div>
          </div>
        )}

        {state.result && (
          <div className="text-center border-t border-gray-200 dark:border-neutral-700 pt-6">
            <p className="text-3xl font-extrabold text-gray-900 dark:text-neutral-100 mb-1">
              {state.result.score}/{state.result.outOf} 🧠
            </p>
            <p className="text-gray-700 dark:text-neutral-300 mb-1">{cheer(state.result.score, state.result.outOf)}</p>
            <p className="text-sm text-gray-500 dark:text-neutral-400">
              {state.result.betterThan !== null
                ? `Better than ${state.result.betterThan}% of readers.`
                : 'You’re one of the first to finish this one.'}
            </p>
          </div>
        )}

        {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
      </div>
    </div>
  );
}
