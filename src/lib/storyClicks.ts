// Clicks are recorded per story (UserAnalytics, eventType STORY_CLICK) so a
// reader's taste can be learned and yearly recaps can count what was read.

export const STORY_CLICK = 'story_click';

export interface ClickedStory {
  title: string;
  url: string;
  topic: string;
  source: string;
}

interface StoredSection {
  category?: unknown;
  articles?: unknown;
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
      // Extra stories sit in a "misc" section; their own category is the real topic.
      const topic = section.category === 'misc' || !section.category ? a.category : section.category;
      return { title: String(a.title ?? ''), url, topic: typeof topic === 'string' ? topic : 'misc', source: String((other ?? a).source ?? '') };
    }
  }
  return null;
}
