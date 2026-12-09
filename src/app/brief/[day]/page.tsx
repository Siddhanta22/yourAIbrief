import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { briefDay } from '@/core/dailyBrief';
import { readDailyBrief } from '@/core/dailyBriefStore';
import { readyExtras } from '@/core/storyNoteStore';
import { siteUrl } from '@/core/siteUrl';
import { longDate } from '@/core/edition';
import { Edition } from '@/components/edition/Edition';

// A day's edition. Past days are frozen; today's grows hourly, so pages are
// rebuilt at most every 5 minutes.
export const revalidate = 300;

type Props = { params: Promise<{ day: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const day = briefDay((await params).day);
  const brief = day ? await readDailyBrief(day) : null;
  if (!day || !brief) return { title: 'Edition not found · YourAIbrief', robots: { index: false } };
  const title = `The AI news, ${longDate(day)} · YourAIbrief`;
  const description = brief.stories
    .slice(0, 3)
    .map((s) => s.title)
    .join(' · ');
  return {
    title,
    description,
    alternates: { canonical: `${siteUrl()}/brief/${day}` },
    openGraph: { title, description, type: 'article', url: `${siteUrl()}/brief/${day}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function BriefDayPage({ params }: Props) {
  const day = briefDay((await params).day);
  const brief = day ? await readDailyBrief(day) : null;
  if (!day || !brief) notFound();

  const isToday = day === new Date().toISOString().slice(0, 10);
  const extras = isToday ? await readyExtras(new Date()).catch(() => null) : null;
  return <Edition day={day} stories={brief.stories} extras={extras} fillingUp={null} previous={brief.previous} next={brief.next} isToday={isToday} />;
}
