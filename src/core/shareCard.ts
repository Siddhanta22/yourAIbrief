import type { DailyStory } from './dailyBrief';
import { FULL_EDITION, layEdition, longDate } from './edition';

// What a day's share card says: the front page of that day's edition as
// readers keeping up see it (the default when the link is opened). Apps keep
// a link's first preview for days, so while the day is still filling up (as
// the homepage counts it) and its lead may change, there is no headline card.
export function dayCard(day: string, stories: DailyStory[]): { date: string; headline: string; more: string } | null {
  if (stories.length < FULL_EDITION) return null;
  const lead = layEdition(stories, 'curious', 'standard').bigOne;
  if (!lead) return null;
  return { date: longDate(day), headline: lead.title, more: `and ${stories.length - 1} more stories` };
}

// Headline size on a 1200 x 630 card: large when short, smaller as it grows.
// The card allows three lines at the largest size and four at the others.
export function headlineSize(headline: string): number {
  if (headline.length <= 45) return 84;
  if (headline.length <= 80) return 64;
  return 52;
}
