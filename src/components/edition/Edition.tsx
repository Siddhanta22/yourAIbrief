'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import type { DailyStory } from '@/core/dailyBrief';
import type { Extras } from '@/core/extras';
import { extrasForLevel } from '@/core/extras';
import { LENGTHS, type Length, type Level } from '@/core/readerPrefs';
import { layEdition, longDate, readingMinutes } from '@/core/edition';
import { FullStory, LeadStory, OneLiner, MoreFromTheDay } from './Story';
import { NumberBox, Quiz, TermBox, TryThis } from './Extras';
import { SignupSlip, StartBar } from './Signup';
import { BriefBar, type MyBrief } from './BriefBar';

// Thumbnails go on this many stories after The Big One; the rest are text.
const THUMBNAILS = 3;
const LEVEL_KEY = 'edition:level';
const LENGTH_KEY = 'edition:length';

const LEVEL_LABEL: Record<Level, string> = { builder: 'Builders', curious: 'Keeping up' };
const LENGTH_LABEL: Record<Length, string> = { quick: 'Skim', standard: 'Read', deep: 'Dive' };

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

interface EditionProps {
  day: string;
  stories: DailyStory[];
  extras: Extras | null; // today's term, tool and quiz; none on past days
  fillingUp: string | null; // the newer day still being filled, when an older one is shown
  previous: string | null;
  next: string | null;
  isToday: boolean;
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useShortcuts(onHelp: () => void) {
  useEffect(() => {
    let current = -1;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const stories = [...document.querySelectorAll<HTMLElement>('[data-story]')];
      if (e.key === '?') {
        e.preventDefault();
        onHelp();
        return;
      }
      if (e.key !== 'j' && e.key !== 'k' && e.key !== 'o') return;
      if (stories.length === 0) return;
      const focused = stories.findIndex((s) => s.contains(document.activeElement));
      if (focused >= 0) current = focused;
      if (e.key === 'o') {
        const link = stories[Math.max(current, 0)]?.querySelector<HTMLAnchorElement>('[data-story-link]');
        if (link) window.open(link.href, '_blank', 'noopener');
        return;
      }
      current = e.key === 'j' ? Math.min(current + 1, stories.length - 1) : Math.max(current - 1, 0);
      const story = stories[current];
      story.querySelector<HTMLElement>('[data-story-link]')?.focus({ preventScroll: true });
      story.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onHelp]);
}

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const row = (key: string, what: string) => (
    <div className="flex gap-4 py-2 border-b border-rule last:border-0">
      <kbd className="w-8 text-center font-sans font-semibold border border-ink/40 bg-paper-2">{key}</kbd>
      <span>{what}</span>
    </div>
  );
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto bg-paper text-ink border-2 border-ink p-6 w-[min(22rem,90vw)] backdrop:bg-ink/40">
      <h2 className="font-display font-bold text-2xl">Keyboard shortcuts</h2>
      <div className="mt-4 text-[15px]">
        {row('j', 'Next story')}
        {row('k', 'Previous story')}
        {row('o', 'Open the story')}
        {row('?', 'Show this list')}
      </div>
      <form method="dialog" className="mt-5">
        <button className="btn-line w-full">Close</button>
      </form>
    </dialog>
  );
}

// "You're all caught up", with the full stop stamped in red when it scrolls into view.
function CaughtUp() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const dot = ref.current;
    if (!dot) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        dot.classList.add('stamped');
        io.disconnect();
      }
    }, { threshold: 1 });
    io.observe(dot);
    return () => io.disconnect();
  }, []);
  return (
    <p className="font-display font-extrabold text-[40px] sm:text-[56px] leading-none tracking-[-0.02em]">
      You’re all caught up
      <span ref={ref} className="full-stop text-accent">
        .
      </span>
    </p>
  );
}

export function Edition({ day, stories, extras, fillingUp, previous, next, isToday }: EditionProps) {
  const { status } = useSession();
  const [level, setLevel] = useState<Level>('curious');
  const [length, setLength] = useState<Length>('standard');
  const [mine, setMine] = useState<MyBrief | null>(null);
  const [help, setHelp] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  // The reader's last choice on this browser; a signed-in reader's own settings win.
  useEffect(() => {
    const l = localStorage.getItem(LEVEL_KEY);
    const n = localStorage.getItem(LENGTH_KEY);
    if (l === 'builder' || l === 'curious') setLevel(l);
    if ((LENGTHS as readonly string[]).includes(n ?? '')) setLength(n as Length);
  }, []);
  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/user/brief')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.success) return;
        setMine(data);
        if (data.state === 'none') return;
        setLevel(data.level);
        setLength(data.length);
      })
      .catch(() => {});
  }, [status]);

  // The one moment of motion here: the stories settle back in after a switch.
  const settle = () => {
    if (!reduceMotion()) body.current?.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  };
  const pickLevel = (l: Level) => {
    if (l === level) return;
    localStorage.setItem(LEVEL_KEY, l);
    setLevel(l);
    settle();
  };
  const pickLength = (l: Length) => {
    if (l === length) return;
    localStorage.setItem(LENGTH_KEY, l);
    setLength(l);
    settle();
  };

  const layout = useMemo(() => layEdition(stories, level, length), [stories, level, length]);
  const minutes = useMemo(() => readingMinutes(stories, level), [stories, level]);
  const boxes = extrasForLevel(extras, level);
  // Most of what a length changes is far below the fold, so the bar says what this one holds.
  const fullCount = layout.sections.reduce((n, sec) => n + sec.stories.length, 0);
  const holds = [layout.bigOne && 'The Big One', fullCount > 0 && `${fullCount} ${fullCount === 1 ? 'story' : 'stories'}`].filter(Boolean) as string[];
  const holdsLine =
    holds.join(fullCount > 0 && layout.bigOne ? ', ' : '') +
    (layout.lightning.length > 0 ? `, plus ${layout.lightning.length} in the Lightning Round` : '');
  // Signed-out visitors, and people who signed in but never finished signing up.
  const offerSignup = status !== 'authenticated' || mine?.state === 'none';
  const toggleHelp = useCallback(() => setHelp((h) => !h), []);
  useShortcuts(toggleHelp);

  const sideBoxes = (
    <>
      {layout.number && <NumberBox {...layout.number} />}
      {boxes?.term && <TermBox term={boxes.term} />}
    </>
  );
  const hasSide = !!(layout.number || boxes?.term);
  let thumbs = 0;

  return (
    <main className="bg-paper text-ink">
      {mine && mine.state !== 'none' && <BriefBar brief={mine} />}

      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* The edition's masthead line: date, where it sits among the days, and the switches. */}
        <header className="pt-8 sm:pt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div>
              <p className="text-sm font-semibold text-accent">{isToday ? 'Today’s edition' : 'Edition'}</p>
              <h1 className="font-display font-bold text-[30px] sm:text-[40px] leading-tight tracking-[-0.015em]">{longDate(day)}</h1>
              {fillingUp && <p className="text-[15px] text-muted mt-1">{weekday(fillingUp)}’s edition is still coming together. Here’s {weekday(day)}’s in the meantime.</p>}
            </div>
            <nav aria-label="Other editions" className="flex gap-5 text-[15px]">
              {previous && (
                <Link href={`/brief/${previous}`} className="link-ink text-muted">
                  {weekday(previous)}
                </Link>
              )}
              {next && (
                <Link href={`/brief/${next}`} className="link-ink text-muted">
                  {weekday(next)}
                </Link>
              )}
              <Link href="/brief/past" className="link-ink text-muted">
                Past editions
              </Link>
            </nav>
          </div>

          <div className="mt-5 py-3 border-t border-ink border-b-[3px] flex flex-wrap items-center gap-x-8 gap-y-3 text-[15px]">
            <div className="flex items-center gap-3">
              <span className="text-muted">Written for</span>
              <div role="group" aria-label="Written for" className="flex border border-ink">
                {(['curious', 'builder'] as Level[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={level === l}
                    onClick={() => pickLevel(l)}
                    className={`px-3 min-h-10 font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      level === l ? 'bg-ink text-paper' : 'hover:bg-paper-2'
                    }`}
                  >
                    {LEVEL_LABEL[l]}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-muted mr-2">Length</span>
              {LENGTHS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={length === l}
                  onClick={() => pickLength(l)}
                  className={`px-2 min-h-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    length === l ? 'font-semibold shadow-[inset_0_-2px_0_var(--accent)]' : 'text-muted hover:text-ink'
                  }`}
                >
                  {LENGTH_LABEL[l]} <span className="text-muted font-normal">{minutes[l]} min</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={toggleHelp} className="hidden md:inline ml-auto text-sm text-muted link-ink">
              Shortcuts <kbd className="font-sans">?</kbd>
            </button>
          </div>
          <p aria-live="polite" className="mt-2 text-sm text-muted">
            {LENGTH_LABEL[length]}: {holdsLine}.
          </p>
        </header>

        <div ref={body} className={`pt-8 pb-16 ${hasSide ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12' : ''}`}>
          <div className="min-w-0 max-w-3xl">
            {layout.bigOne && (
              <div id="the-big-one">
                <LeadStory story={layout.bigOne} level={level} />
              </div>
            )}

            {offerSignup && (
              <div className="mt-10">
                <SignupSlip level={level} length={length} />
              </div>
            )}

            {hasSide && <div className="lg:hidden mt-10 space-y-8">{sideBoxes}</div>}

            {layout.sections.map((section) => (
              <section key={section.id} aria-labelledby={`sec-${section.id}`} className="pt-10">
                <h2 id={`sec-${section.id}`} className="text-[15px] font-semibold text-accent border-b border-ink pb-2">
                  {section.label}
                </h2>
                <div className="divide-y divide-rule">
                  {section.stories.map((s) => (
                    <FullStory key={s.url} story={s} level={level} thumbnail={!!s.image && thumbs++ < THUMBNAILS} />
                  ))}
                </div>
              </section>
            ))}

            {layout.lightning.length > 0 && (
              <section aria-labelledby="lightning" className="pt-10">
                <h2 id="lightning" className="text-[15px] font-semibold text-accent border-b border-ink pb-2">
                  Lightning Round
                </h2>
                <ul className="divide-y divide-rule">
                  {layout.lightning.map((s) => (
                    <OneLiner key={s.url} story={s} />
                  ))}
                </ul>
              </section>
            )}

            <MoreFromTheDay stories={layout.more} />

            {boxes?.tool && <TryThis tool={boxes.tool} />}
            {boxes?.quiz && boxes.quiz.length > 0 && <Quiz questions={boxes.quiz} />}

            <div className="mt-14 pt-10 border-t-[3px] border-ink">
              <CaughtUp />
              <p className="font-serif text-lg text-ink-2 mt-4">
                That’s the AI news worth knowing{isToday ? ' today' : ` on ${weekday(day)}`}.{' '}
                <Link href="/brief/past" className="link-ink">
                  Past editions
                </Link>
              </p>
            </div>

            {offerSignup && (
              <div className="mt-12">
                <SignupSlip id="subscribe" big level={level} length={length} />
              </div>
            )}
          </div>

          {hasSide && (
            <aside className="hidden lg:block">
              <div className="sticky top-24 space-y-8">{sideBoxes}</div>
            </aside>
          )}
        </div>
      </div>

      {offerSignup && <StartBar after="the-big-one" />}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </main>
  );
}
