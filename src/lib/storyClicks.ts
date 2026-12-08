import { ISSUE_SECTION_IDS } from './taxonomy';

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

// The sections of the new email (see planIssue): none of them is a topic.
const ISSUE_SECTIONS = new Set(ISSUE_SECTION_IDS);

interface StoredSection {
  category?: unknown;
  articles?: unknown;
}

// The topic a story in a stored issue counts toward. In the new email a story
// carries its own topic, whatever section holds it. In older issues a section
// was a topic, apart from the "misc" one of extra stories, where the story's
// category was its topic.
export function storyTopic(section: { category?: unknown }, article: { topic?: unknown; category?: unknown }): unknown {
  if (typeof article.topic === 'string') return article.topic;
  const sectionIsTopic = typeof section.category === 'string' && section.category !== 'misc' && !ISSUE_SECTIONS.has(section.category);
  return sectionIsTopic ? section.category : article.category;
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
      const topic = storyTopic(section, a);
      return {
        title: String(a.title ?? ''),
        url,
        topic: typeof topic === 'string' ? topic : 'misc',
        source: String((other ?? a).source ?? ''),
        section: typeof a.section === 'string' ? a.section : null,
      };
    }
  }
  return null;
}
