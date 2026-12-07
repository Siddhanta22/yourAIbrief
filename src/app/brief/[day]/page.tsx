import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { briefDay } from '@/lib/dailyBrief';
import { readDailyBrief } from '@/lib/dailyBriefStore';
import { TOPICS } from '@/lib/topics';
import { siteUrl } from '@/lib/siteUrl';
import BriefStories from './brief-stories';

// Rendered per request (one small read), so a day saved a minute ago shows at once.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ day: string }> };

function longDate(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const day = briefDay((await params).day);
  const brief = day ? await readDailyBrief(day) : null;
  if (!day || !brief) return { title: 'Today in AI · YourAIbrief', robots: { index: false } };
  const title = `Today in AI: ${longDate(day)} · YourAIbrief`;
  const description = brief.stories
    .slice(0, 3)
    .map((s) => s.title)
    .join(' · ');
  return {
    title,
    description,
    alternates: { canonical: `${siteUrl()}/brief/${day}` },
    openGraph: { title, description, type: 'article', url: `${siteUrl()}/brief/${day}` },
    twitter: { card: 'summary', title, description },
  };
}

export default async function BriefDayPage({ params }: Props) {
  const day = briefDay((await params).day);
  const brief = day ? await readDailyBrief(day) : null;
  if (!day || !brief) notFound();

  const topics = TOPICS.filter((t) => brief.stories.some((s) => s.category === t.id)).map((t) => ({ id: t.id, label: t.label }));

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900">
      <div className="max-w-2xl mx-auto px-4 py-10">
        <p className="text-sm font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">📰 Today in AI</p>
        <h1 className="text-3xl font-extrabold text-gray-900 dark:text-neutral-100 mt-1">{longDate(day)}</h1>
        <p className="text-gray-600 dark:text-neutral-400 mt-2">
          The {brief.stories.length} AI stories that mattered most that day, across every topic. Most-covered first.
        </p>

        <nav className="flex justify-between text-sm mt-4 mb-6">
          {brief.previous ? (
            <Link href={`/brief/${brief.previous}`} className="text-blue-600 dark:text-blue-400 font-semibold">
              ← {longDate(brief.previous)}
            </Link>
          ) : (
            <span />
          )}
          {brief.next && (
            <Link href={`/brief/${brief.next}`} className="text-blue-600 dark:text-blue-400 font-semibold">
              {longDate(brief.next)} →
            </Link>
          )}
        </nav>

        <BriefStories stories={brief.stories} topics={topics} />

        <section className="mt-10 rounded-2xl bg-blue-600 text-white p-6 text-center">
          <h2 className="text-xl font-extrabold">Get this in your inbox, tuned to you</h2>
          <p className="mt-1 text-blue-100">Pick your topics and the time. Free, and you can pause or leave any time.</p>
          <Link href="/#subscribe" className="inline-block mt-4 rounded-lg bg-white text-blue-700 font-bold px-5 py-2.5 hover:bg-blue-50">
            Subscribe free
          </Link>
        </section>
      </div>
    </div>
  );
}
