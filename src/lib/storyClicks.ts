// Clicks are recorded per story (UserAnalytics, eventType STORY_CLICK) so a
// reader's taste can be learned and yearly recaps can count what was read.

export const STORY_CLICK = 'story_click';

export interface ClickedStory {
  title: string;
  url: string;
  topic: string;
  source: string;
  section: string | null; // where the story was filed (see taxonomy), whatever part of the issue showed it
}

interface StoredSection {
  articles?: unknown;
}

// The topic a story in a stored issue counts toward: its own, whatever section holds it.
export function storyTopic(article: { topic?: unknown }): string | null {
  return typeof article.topic === 'string' ? article.topic : null;
}

// Finds a link in an issue's stored sections (Newsletter.sections JSON).
export function clickedStory(sections: unknown, url: string): ClickedStory | null {
  if (!Array.isArray(sections)) return null;
  for (const section of sections as StoredSection[]) {
    if (!Array.isArray(section?.articles)) continue;
    for (const a of section.articles as Record<string, unknown>[]) {
      const other = Array.isArray(a?.alsoCoveredBy)
        ? (a.alsoCoveredBy as { source?: unknown; url?: unknown }[]).find((o) => o?.url === url)
        : undefined;
      if (a?.url !== url && !other) continue;
      return {
        title: String(a.title ?? ''),
        url,
        topic: storyTopic(a) ?? 'misc',
        source: String((other ?? a).source ?? ''),
        section: typeof a.section === 'string' ? a.section : null,
      };
    }
  }
  return null;
}
