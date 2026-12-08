// The brief's sections and topics. Every story gets one of each: Claude picks
// them, and the keyword rules in storySort stand in when Claude has no answer.
// Sections are the same for everyone; topics only change the ranking inside them.

import type { Level } from './readerPrefs';

// The sections a story can be filed in. The Big One, Lightning Round and Try
// This are chosen when an issue is put together, so no story is filed there.
export const STORY_SECTIONS = [
  { id: 'drops', emoji: '🚀', label: 'Fresh Drops', description: 'New models, products and features you can use or will hear about.' },
  { id: 'money', emoji: '💰', label: 'Follow the Money', description: 'Funding, deals, earnings and the business of AI.' },
  { id: 'rulebook', emoji: '⚖️', label: 'Rulebook', description: 'Laws, court cases, regulators and the fights over who sets the rules.' },
  { id: 'lab', emoji: '🔬', label: 'Lab Notes', description: 'Research findings and what studies say AI can and can’t do.' },
  { id: 'hood', emoji: '🔧', label: 'Under the Hood', description: 'How it works: architectures, open weights, tooling and engineering detail.' },
] as const;

export type SectionId = (typeof STORY_SECTIONS)[number]['id'];
export const SECTION_IDS: readonly SectionId[] = STORY_SECTIONS.map((s) => s.id);

export const STORY_TOPICS = [
  { id: 'models', emoji: '🧠', label: 'Models & Labs', description: 'OpenAI, Anthropic, Google, Meta and the models they release.' },
  { id: 'agents', emoji: '🤖', label: 'Agents & Automation', description: 'AI that takes actions: coding agents, assistants that use tools.' },
  { id: 'everyday', emoji: '🛠️', label: 'Everyday AI', description: 'AI in the apps, phones and services people use every day.' },
  { id: 'chips', emoji: '🔌', label: 'Chips & Energy', description: 'GPUs, data centres and the power they need.' },
  { id: 'business', emoji: '💰', label: 'Business & Markets', description: 'Startups, big tech, investors and the AI economy.' },
  { id: 'work', emoji: '💼', label: 'Work & Skills', description: 'Jobs, hiring, learning and how work is changing.' },
  { id: 'policy', emoji: '⚖️', label: 'Policy & Power', description: 'Governments, laws, courts and geopolitics.' },
  { id: 'safety', emoji: '🔐', label: 'Safety & Security', description: 'Misuse, cyberattacks, privacy and keeping AI under control.' },
  { id: 'science', emoji: '🔬', label: 'Science & Health', description: 'AI in medicine, biology, climate and discovery.' },
  { id: 'robots', emoji: '🦾', label: 'Robots & Physical AI', description: 'Robots, self-driving cars, drones and AI in the physical world.' },
  { id: 'culture', emoji: '🎨', label: 'Culture & Society', description: 'Art, media, education, relationships and AI’s place in daily life.' },
] as const;

export type StoryTopicId = (typeof STORY_TOPICS)[number]['id'];
export const STORY_TOPIC_IDS: readonly StoryTopicId[] = STORY_TOPICS.map((t) => t.id);

// The sections an issue is built from (see planIssue): the filed sections
// above, plus the ones chosen when the issue is put together.
export const BIG_ONE = 'big-one';
export const LIGHTNING = 'lightning';
export const BUBBLE = 'bubble'; // Outside Your Bubble: one strong story from a topic the reader set to Less
export const TRY_THIS = 'try';
export const ISSUE_SECTION_IDS: readonly string[] = [BIG_ONE, ...SECTION_IDS, LIGHTNING, BUBBLE, TRY_THIS];
// Try This is a tool, not news: it isn't counted, previewed or written up as a story.
export const isNews = (section: { id: string }) => section.id !== TRY_THIS;

export const SECTION_EMOJI: Record<string, string> = {
  [BIG_ONE]: '⭐',
  ...Object.fromEntries(STORY_SECTIONS.map((s) => [s.id, s.emoji])),
  [LIGHTNING]: '⚡',
  [BUBBLE]: '🔭',
  [TRY_THIS]: '🎁',
};

// What a reader at this level finds in every brief, in order (see planIssue),
// for the emails and pages that explain the brief.
export function sectionGuide(level: Level): { emoji: string; label: string; description: string }[] {
  return [
    { emoji: SECTION_EMOJI[BIG_ONE], label: 'The Big One', description: 'The story everyone will be talking about.' },
    ...STORY_SECTIONS.filter((s) => s.id !== 'hood' || level === 'builder'),
    { emoji: SECTION_EMOJI[LIGHTNING], label: 'Lightning Round', description: 'Everything else worth knowing, one line each.' },
    { emoji: SECTION_EMOJI[TRY_THIS], label: 'Try This', description: level === 'builder' ? 'A trending model to try.' : 'One app or feature to try today.' },
  ];
}

export const isSectionId = (v: unknown): v is SectionId => SECTION_IDS.includes(v as SectionId);
export const isStoryTopicId = (v: unknown): v is StoryTopicId => STORY_TOPIC_IDS.includes(v as StoryTopicId);

// A story's label on the homepage cards: its section's emoji and its topic.
export function storyLabel(story: { topic?: string | null; section?: string | null }): string {
  const topic = STORY_TOPICS.find((t) => t.id === story.topic)?.label ?? 'AI';
  const emoji = story.section ? SECTION_EMOJI[story.section] : undefined;
  return emoji ? `${emoji} ${topic}` : topic;
}

// A topic's name for readers.
export function topicLabel(id: string): string {
  return STORY_TOPICS.find((t) => t.id === id)?.label ?? id;
}
