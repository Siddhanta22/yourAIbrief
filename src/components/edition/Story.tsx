'use client';

import { useState } from 'react';
import type { DailyStory } from '@/core/dailyBrief';
import type { Level } from '@/core/readerPrefs';

// One story in the edition. Every story is an <article data-story> so the
// j / k shortcuts can move between them.

const ALSO_SHOWN = 3;

function why(story: DailyStory, level: Level): string | null {
  return level === 'builder' ? story.builderWhy ?? story.whyItMatters : story.whyItMatters;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// A picture that gives way to the outlet's name when the site blocks it.
function Picture({ story, big }: { story: DailyStory; big: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!story.image) return null;
  const box = big ? 'aspect-[16/9] w-full' : 'aspect-[4/3] w-28 sm:w-40 shrink-0';
  if (broken) {
    return (
      <div aria-hidden="true" className={`${box} bg-paper-2 flex items-center justify-center p-2 text-center font-display font-bold text-muted text-sm`}>
        {story.source}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pictures come from any outlet's own site
    <img
      src={story.image}
      alt=""
      loading={big ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setBroken(true);
      }}
      className={`${box} object-cover bg-paper-2`}
    />
  );
}

export function AlsoCoveredBy({ story }: { story: DailyStory }) {
  const others = story.alsoCoveredBy;
  const [all, setAll] = useState(false);
  if (others.length === 0) return null;
  const shown = all ? others : others.slice(0, ALSO_SHOWN);
  return (
    <p className="text-sm text-muted mt-3">
      Also covered by{' '}
      {shown.map((o, i) => (
        <span key={o.url}>
          {i > 0 && (i === shown.length - 1 && all ? ' and ' : ', ')}
          <a href={o.url} target="_blank" rel="noopener noreferrer" className="link-ink text-ink-2">
            {o.source || hostOf(o.url)}
          </a>
        </span>
      ))}
      {!all && others.length > ALSO_SHOWN && (
        <>
          {' '}
          <button type="button" onClick={() => setAll(true)} className="link-ink text-ink-2">
            and {others.length - ALSO_SHOWN} more
          </button>
        </>
      )}
    </p>
  );
}

function Meta({ story }: { story: DailyStory }) {
  return <p className="text-sm text-muted"><span className="font-semibold text-ink-2">{story.source}</span></p>;
}

function Headline({ story, size }: { story: DailyStory; size: 'lead' | 'full' }) {
  const cls =
    size === 'lead'
      ? 'font-display font-bold text-[34px] sm:text-[48px] leading-[1.04] tracking-[-0.02em] text-balance'
      : 'font-display font-bold text-[22px] sm:text-2xl leading-snug';
  return (
    <h3 className={`${cls} mt-1 [overflow-wrap:break-word]`}>
      <a href={story.url} target="_blank" rel="noopener noreferrer" data-story-link className="hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {story.title}
      </a>
    </h3>
  );
}

function Body({ story, level, size }: { story: DailyStory; level: Level; size: 'lead' | 'full' }) {
  const line = why(story, level);
  return (
    <>
      {story.summary && (
        <p className={`font-serif text-ink-2 mt-3 ${size === 'lead' ? 'text-xl leading-normal' : 'text-lg leading-relaxed'}`}>{story.summary}</p>
      )}
      {line && (
        <div className="mt-4 border-l-[3px] border-ink pl-4">
          <p className="text-sm font-semibold">{level === 'builder' ? 'Why it matters to builders' : 'Why it matters'}</p>
          <p className="font-serif text-lg leading-relaxed mt-0.5">{line}</p>
        </div>
      )}
      {story.otherSide && (
        <div className="mt-3 bg-paper-2 px-4 py-3">
          <p className="text-sm font-semibold">
            The other side <span className="font-normal text-muted">· written by AI</span>
          </p>
          <p className="font-serif text-lg leading-relaxed mt-0.5 text-ink-2">{story.otherSide}</p>
        </div>
      )}
      <AlsoCoveredBy story={story} />
    </>
  );
}

export function LeadStory({ story, level }: { story: DailyStory; level: Level }) {
  return (
    <article data-story className="scroll-mt-32">
      <p className="text-sm font-semibold text-accent">The Big One</p>
      <Headline story={story} size="lead" />
      <div className="mt-2 mb-5">
        <Meta story={story} />
      </div>
      <Picture story={story} big />
      <Body story={story} level={level} size="lead" />
    </article>
  );
}

export function FullStory({ story, level, thumbnail }: { story: DailyStory; level: Level; thumbnail: boolean }) {
  return (
    <article data-story className="py-7 first:pt-4 scroll-mt-32">
      <div className="flex gap-4 sm:gap-6 items-start">
        <div className="min-w-0 flex-1">
          <Meta story={story} />
          <Headline story={story} size="full" />
        </div>
        {thumbnail && <Picture story={story} big={false} />}
      </div>
      <Body story={story} level={level} size="full" />
    </article>
  );
}

export function OneLiner({ story }: { story: DailyStory }) {
  return (
    <li data-story className="py-3 scroll-mt-32">
      <a href={story.url} target="_blank" rel="noopener noreferrer" data-story-link className="font-serif text-lg leading-snug hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
        {story.title}
      </a>
      <span className="text-sm text-muted ml-2">{story.source}</span>
    </li>
  );
}

// The rest of the day's stories, folded: every saved story stays on the page
// (and in its HTML), without lengthening the edition. Not a j/k stop.
export function MoreFromTheDay({ stories }: { stories: DailyStory[] }) {
  if (stories.length === 0) return null;
  return (
    <details className="group mt-10 border-t border-ink">
      <summary className="flex items-baseline justify-between gap-4 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="text-[15px] font-semibold text-accent">More from this day</span>
        <span className="text-sm text-muted">
          <span className="group-open:hidden">Show {stories.length} more</span>
          <span className="hidden group-open:inline">Hide</span>
        </span>
      </summary>
      <ul className="divide-y divide-rule border-t border-rule">
        {stories.map((s) => (
          <li key={s.url} className="py-2.5">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-serif text-[17px] leading-snug hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
              {s.title}
            </a>
            <span className="text-sm text-muted ml-2">{s.source}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
