'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PaperNotice, NoticeTitle, NoticeText, Spinner } from '@/components/paper/Paper';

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
const choiceButton =
  'w-full text-left px-4 py-3 min-h-11 border border-ink/40 text-ink font-serif text-lg leading-snug transition-colors duration-150 hover:border-ink hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
const pickedButton = `${choiceButton} border-ink border-2 bg-paper-2`;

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
      <PaperNotice>
        {error ? (
          <>
            <NoticeTitle>That didn’t go through.</NoticeTitle>
            <NoticeText>{error}</NoticeText>
            <button className="btn-line mt-6" onClick={() => load()}>
              Try again
            </button>
          </>
        ) : (
          <Spinner label="Loading the quiz…" />
        )}
      </PaperNotice>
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
    <PaperNotice>
      <p className="text-sm font-semibold text-accent mb-4">Quiz time</p>

      {just?.answered && (
        <section className="mb-8">
          <NoticeTitle>{just.answered.correct ? 'Right!' : 'Not quite.'}</NoticeTitle>
          <p className="text-[15px] text-muted mt-2">{just.question}</p>
          <NoticeText>
            The answer: <strong className="text-ink">{just.choices[just.answered.answer]}</strong>. {just.answered.explanation}
          </NoticeText>
          <a href={just.answered.readUrl} className="link-ink inline-block mt-3 font-semibold">
            Read the story
          </a>
        </section>
      )}

      {next && (
        <section className={just?.answered ? 'pt-8 border-t border-rule' : ''}>
          <p className="text-sm text-muted mb-1">
            Question {nextIndex + 1} of {state.questions.length}
          </p>
          <h2 className="font-display font-bold text-2xl leading-snug mb-4">{next.question}</h2>
          {arrived && <p className="text-[15px] text-muted mb-3">Tap your answer to lock it in.</p>}
          <div className="grid gap-2">
            {next.choices.map((c, j) => (
              <button key={j} className={arrived?.a === j ? pickedButton : choiceButton} disabled={busy} onClick={() => load({ q: nextIndex, a: j })}>
                <span className="font-sans font-semibold text-muted mr-2">{LETTERS[j]}</span>
                {c}
              </button>
            ))}
          </div>
        </section>
      )}

      {state.result && (
        <section className="mt-8 pt-8 border-t-[3px] border-ink">
          <p className="font-display font-extrabold text-5xl leading-none">
            {state.result.score}
            <span className="text-muted">/{state.result.outOf}</span>
          </p>
          <NoticeText>{cheer(state.result.score, state.result.outOf)}</NoticeText>
          <p className="text-[15px] text-muted mt-1">
            {state.result.betterThan !== null
              ? `Better than ${state.result.betterThan}% of readers.`
              : 'You’re one of the first to finish this one.'}
          </p>
        </section>
      )}

      {error && <p role="alert" className="text-[15px] text-accent mt-4">{error}</p>}
    </PaperNotice>
  );
}
