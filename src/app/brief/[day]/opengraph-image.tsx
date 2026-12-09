import { notFound } from 'next/navigation';
import { briefDay } from '@/core/dailyBrief';
import { readDayStories } from '@/core/dailyBriefStore';
import { dayCard } from '@/core/shareCard';
import { CARD_SIZE, dayCardImage, siteCardImage } from '@/components/share/cards';

// The picture shown under a link to a day's edition: its front page.
// Today's edition grows hourly, so the picture is redrawn at most every 5 minutes.
export const revalidate = 300;
export const alt = 'The front page of this day’s YourAIbrief';
export const size = CARD_SIZE;
export const contentType = 'image/png';

type Props = { params: Promise<{ day: string }> };

export default async function DayImage({ params }: Props) {
  const day = briefDay((await params).day);
  if (!day) notFound();
  // A database hiccup still gives the link a picture: the site card.
  const stories = await readDayStories(day).catch(() => undefined);
  if (stories === null) notFound();
  const front = stories ? dayCard(day, stories) : null;
  return front ? dayCardImage(front) : siteCardImage();
}
