'use client';

import { useState } from 'react';
import type { QuizQuestion, Term, Tool } from '@/core/extras';

const box = 'border-t-[3px] border-ink pt-4';

// The box can sit in a narrow side column, so the type shrinks until the
// longest word fits the box's width (cqi): "$2B" stays huge, "$100,000,000,000"
// gets smaller rather than breaking. Measured in the display face (which widens
// at small sizes): digits and lowercase run at most ~0.71em a character,
// capitals up to ~1em ("W").
const emWidth = (word: string) => [...word].reduce((sum, c) => sum + (/[A-Z]/.test(c) ? 1 : 0.72), 0);
function numberFontSize(value: string): string {
  const widest = Math.max(...value.split(/\s+/).map(emWidth));
  return `min(3.75rem, calc(100cqi / ${widest.toFixed(2)}))`;
}

export function NumberBox({ value, label, url }: { value: string; label: string; url: string }) {
  return (
    <aside className={`${box} @container`} aria-label="The number">
      <p className="text-sm font-semibold text-accent">The number</p>
      <p className="font-display font-extrabold leading-[1.05] mt-2 text-balance wrap-break-word" style={{ fontSize: numberFontSize(value) }}>
        {value}
      </p>
      <p className="font-serif text-lg text-ink-2 mt-2">{label}</p>
      <a href={url} target="_blank" rel="noopener noreferrer" className="link-ink text-sm text-muted inline-block mt-2">
        From the story
      </a>
    </aside>
  );
}

export function TermBox({ term }: { term: Term }) {
  return (
    <aside className={box} aria-label="Term of the day">
      <p className="text-sm font-semibold text-accent">Say what?</p>
      <p className="font-display font-bold text-2xl mt-1">{term.term}</p>
      <p className="font-serif text-lg leading-relaxed text-ink-2 mt-1">{term.explanation}</p>
      <a href={term.url} target="_blank" rel="noopener noreferrer" className="link-ink text-sm text-muted inline-block mt-2">
        Where it came up
      </a>
    </aside>
  );
}

export function TryThis({ tool }: { tool: Tool }) {
  return (
    <section aria-labelledby="try-this" className="pt-10">
      <h2 id="try-this" className="text-[15px] font-semibold text-accent border-b border-ink pb-2">
        Try This
      </h2>
      <div className="pt-4">
        <p className="font-display font-bold text-2xl">
          <a href={tool.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
            {tool.name}
          </a>
        </p>
        <p className="font-serif text-lg leading-relaxed text-ink-2 mt-1">{tool.what}</p>
      </div>
    </section>
  );
}

// Answered on the page, nothing saved: tap a choice and the answer shows,
// with the story it came from. The full quiz lives in its own PR.
export function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  const answered = Object.keys(picked).length;
  const right = questions.filter((q, i) => picked[i] === q.answer).length;
  return (
    <section aria-labelledby="quiz" className="pt-10">
      <h2 id="quiz" className="text-[15px] font-semibold text-accent border-b border-ink pb-2">
        Quiz time
      </h2>
      <ol className="divide-y divide-rule">
        {questions.map((q, i) => {
          const choice = picked[i];
          const done = choice !== undefined;
          return (
            <li key={i} className="py-6">
              <p className="text-sm text-muted">
                Question {i + 1} of {questions.length}
              </p>
              <p className="font-display font-bold text-xl leading-snug mt-1">{q.question}</p>
              <div className="grid gap-2 mt-3" role="group" aria-label={`Answers to question ${i + 1}`}>
                {q.choices.map((c, j) => {
                  const isAnswer = j === q.answer;
                  const state = !done ? 'border-ink/40 hover:border-ink hover:bg-paper-2' : isAnswer ? 'border-ink border-2 bg-paper-2' : j === choice ? 'border-accent text-muted line-through' : 'border-rule text-muted';
                  return (
                    <button
                      key={j}
                      type="button"
                      disabled={done}
                      aria-pressed={done ? j === choice : undefined}
                      onClick={() => setPicked((p) => ({ ...p, [i]: j }))}
                      className={`w-full text-left px-4 py-3 min-h-11 border font-serif text-lg leading-snug transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default ${state}`}
                    >
                      <span className="font-sans font-semibold text-muted mr-2 no-underline">{'ABC'[j]}</span>
                      {c}
                    </button>
                  );
                })}
              </div>
              {done && (
                <div className="quiz-reveal mt-3" role="status">
                  <p className="font-semibold">{choice === q.answer ? 'Right!' : `Not quite. It’s ${'ABC'[q.answer]}.`}</p>
                  <p className="font-serif text-lg leading-relaxed text-ink-2 mt-1">{q.explanation}</p>
                  <a href={q.url} target="_blank" rel="noopener noreferrer" className="link-ink text-sm inline-block mt-1">
                    We covered this: read the story
                  </a>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {answered === questions.length && (
        <p className="font-display font-bold text-2xl">
          {right} out of {questions.length}.{' '}
          <span className="font-serif font-normal text-lg text-ink-2">
            {right === questions.length ? 'Nailed it. You really do keep up.' : 'Every answer was in this week’s news. Read the brief and you’ll ace it next time.'}
          </span>
        </p>
      )}
    </section>
  );
}
