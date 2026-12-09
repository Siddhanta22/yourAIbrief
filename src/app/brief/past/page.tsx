import type { Metadata } from 'next';
import Link from 'next/link';
import { listEditions } from '@/core/dailyBriefStore';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = { title: 'Past editions · YourAIbrief' };
export const revalidate = 300;

const month = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  return `${d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${d.getUTCDate()}`;
};

export default async function PastEditions() {
  // As on the homepage: a failed read keeps the last good page, except at build.
  const editions = await listEditions().catch((error) => {
    if (process.env.NEXT_PHASE !== 'phase-production-build') throw error;
    return [];
  });
  const months = new Map<string, typeof editions>();
  for (const e of editions) months.set(month(e.day), [...(months.get(month(e.day)) ?? []), e]);

  return (
    <PaperPage title="Past editions" standfirst="Every day’s AI news, as it was that day. Newest first.">
      {editions.length === 0 && <p className="font-serif text-lg text-ink-2">The first edition is on its way.</p>}
      {[...months].map(([name, days]) => (
        <section key={name} aria-labelledby={`m-${days[0].day.slice(0, 7)}`} className="mb-10">
          <h2 id={`m-${days[0].day.slice(0, 7)}`} className="text-[15px] font-semibold text-accent border-b border-ink pb-2">
            {name}
          </h2>
          <ul className="divide-y divide-rule">
            {days.map((e) => (
              <li key={e.day}>
                <Link
                  href={`/brief/${e.day}`}
                  className="group grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[5rem_minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-4 items-baseline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="text-[15px] text-muted">{short(e.day)}</span>
                  <span className="font-display font-bold text-xl leading-snug group-hover:text-accent [overflow-wrap:break-word]">{e.lead ?? 'Untitled day'}</span>
                  <span className="col-start-2 sm:col-start-auto text-sm text-muted whitespace-nowrap">
                    {e.count} {e.count === 1 ? 'story' : 'stories'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </PaperPage>
  );
}
