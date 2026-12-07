// The topics a subscriber can choose. Every article is filed under exactly one of these.
export const TOPICS = [
  { id: 'ai-news', label: 'AI News (General)' },
  { id: 'startups', label: 'Startups & Funding' },
  { id: 'crypto', label: 'Crypto & Blockchain' },
  { id: 'fintech', label: 'Fintech & Business' },
  { id: 'edtech', label: 'EdTech & Learning' },
  { id: 'autonomous', label: 'Autonomous & Robotics' },
  { id: 'healthtech', label: 'HealthTech & BioAI' },
  { id: 'policy', label: 'Policy & Ethics' },
  { id: 'research', label: 'Research Breakthroughs' },
  { id: 'opinion', label: 'Opinion & Analysis' },
] as const;

export type TopicId = (typeof TOPICS)[number]['id'];

export const TOPIC_IDS: readonly TopicId[] = TOPICS.map((t) => t.id);
