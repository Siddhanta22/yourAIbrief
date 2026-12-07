'use client';

import { useState } from 'react';
import type { DailyStory } from '@/lib/dailyBrief';

// The day's stories with topic filter buttons. Every story is in the page
// for search engines; the buttons only hide the others.
export default function BriefStories({ stories, topics }: { stories: DailyStory[]; topics: { id: string; label: string }[] }) {
  const [topic, setTopic] = useState<string | null>(null);
  const shown = topic ? stories.filter((s) => s.category === topic) : stories;
  const pill = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-sm font-medium border ${
      active
        ? 'bg-blue-600 border-blue-600 text-white'
        : 'bg-white dark:bg-neutral-800 border-gray-200 dark:border-neutral-700 text-gray-700 dark:text-neutral-300 hover:border-blue-400'
    }`;

  return (
    <>
      <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label="Filter by topic">
        <button className={pill(topic === null)} aria-pressed={topic === null} onClick={() => setTopic(null)}>
          All
        </button>
        {topics.map((t) => (
          <button key={t.id} className={pill(topic === t.id)} aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <ol className="space-y-4">
        {shown.map((s) => (
          <li key={s.url} className="rounded-2xl bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 p-5">
            <a href={s.url} target="_blank" rel="noopener" className="text-lg font-bold text-gray-900 dark:text-neutral-100 hover:text-blue-600">
              {s.title}
            </a>
            {s.summary && <p className="mt-2 text-gray-700 dark:text-neutral-300">{s.summary}</p>}
            {s.whyItMatters && (
              <p className="mt-2 text-gray-700 dark:text-neutral-300">
                <strong className="text-gray-900 dark:text-neutral-100">Why it matters:</strong> {s.whyItMatters}
              </p>
            )}
            <p className="mt-3 text-sm text-gray-500 dark:text-neutral-400">
              {s.source}
              {s.alsoCoveredBy.length > 0 && (
                <>
                  {' · Also covered by '}
                  {s.alsoCoveredBy.map((o, i) => (
                    <span key={o.url}>
                      {i > 0 && ', '}
                      <a href={o.url} target="_blank" rel="noopener" className="underline">
                        {o.source}
                      </a>
                    </span>
                  ))}
                </>
              )}
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}
