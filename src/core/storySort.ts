import type { SectionId, StoryTopicId } from './taxonomy';

// Files a story by keywords when Claude has no answer for it (no API key yet,
// a failed batch, a refusal). Rougher than Claude: checked in order, first
// whole-word match wins. A specific subject (security, robots, chips…) beats a
// company name, which beats the general business and policy words.

export interface SortableStory {
  title: string;
  description?: string | null;
}

const words = (terms: string[]) => new RegExp(`\\b(?:${terms.join('|')})\\b`, 'i');

const TOPIC_RULES: [StoryTopicId, RegExp][] = [
  ['safety', words(['security', 'cyber\\w*', 'hack(?:s|ed|ers?|ing)?', 'encryption', 'malware', 'ransomware', 'phishing', 'jailbreaks?', 'deepfakes?', 'scams?', 'privacy', 'surveillance', 'misuse', 'vulnerabilit(?:y|ies)', 'breach(?:es)?', 'leak(?:s|ed)?', 'alignment', 'ai safety'])],
  ['robots', words(['robots?', 'robotics', 'humanoids?', 'self-driving', 'driverless', 'autonomous vehicles?', 'robotaxis?', 'drones?', 'waymo', 'tesla optimus'])],
  ['chips', words(['chips?', 'semiconductors?', 'gpus?', 'nvidia', 'amd', 'tsmc', 'data cent(?:er|re)s?', 'power grids?', 'electricity', 'energy', 'nuclear', 'megawatts?', 'gigawatts?'])],
  ['science', words(['health', 'healthcare', 'medical', 'medicine', 'hospitals?', 'patients?', 'doctors?', 'cancer', 'diseases?', 'drugs?', 'clinical', 'biology', 'proteins?', 'genomics?', 'climate', 'weather', 'physics', 'chemistry', 'materials'])],
  ['agents', words(['agents?', 'agentic', 'automation', 'automate[sd]?', 'computer use', 'claude code', 'codex', 'copilot'])],
  ['work', words(['jobs?', 'workers?', 'workforce', 'employees?', 'employment', 'hiring', 'layoffs?', 'careers?', 'skills', 'graduates?', 'unions?', 'workplace'])],
  ['culture', words(['art', 'artists?', 'music', 'musicians?', 'films?', 'movies?', 'hollywood', 'actors?', 'books?', 'novelists?', 'journalism', 'media', 'schools?', 'students?', 'teachers?', 'education', 'children', 'kids', 'parents', 'relationships?', 'religion'])],
  ['models', words(['openai', 'anthropic', 'claude', 'deepmind', 'gemini', 'chatgpt', 'gpt-?\\d[\\w.]*', 'llama', 'meta ai', 'mistral', 'deepseek', 'qwen', 'xai', 'grok', 'frontier models?', 'llms?', 'language models?', 'open weights', 'open-weights'])],
  ['business', words(['startups?', 'start-ups?', 'founders?', 'funding', 'investors?', 'invest(?:s|ment|ing)?', 'valuation', 'ipo', 'acquires', 'acquisition', 'merger', 'revenue', 'earnings', 'profits?', 'stocks?', 'shares', 'market', 'raises', 'raised'])],
  ['policy', words(['governments?', 'regulat\\w*', 'laws?', 'lawmakers?', 'legislation', 'bill', 'ai act', 'congress', 'senate', 'parliament', 'white house', 'eu', 'china', 'courts?', 'lawsuits?', 'judge', 'copyright', 'export controls?', 'sanctions?', 'military', 'elections?'])],
];

const SECTION_RULES: [SectionId, RegExp][] = [
  ['rulebook', words(['regulat\\w*', 'laws?', 'lawmakers?', 'legislation', 'ai act', 'congress', 'senate', 'parliament', 'courts?', 'lawsuits?', 'sues?', 'sued', 'judge', 'ruling', 'copyright', 'bans?', 'banned', 'investigation', 'antitrust', 'executive order', 'export controls?'])],
  ['money', words(['raises \\$', 'raised \\$', 'funding', 'funding rounds?', 'series [a-f]', 'seed round', 'valuation', 'valued at', 'ipo', 'acquires', 'acquired', 'acquisition', 'merger', 'earnings', 'revenue', 'investors?', 'invests?', 'investment', 'deal'])],
  ['hood', words(['inference', 'latency', 'architecture', 'kernels?', 'quantiz\\w*', 'fine-tun\\w*', 'speculative decoding', 'open[- ]weights', 'open-source models?', 'github', 'sdk', 'repos?', 'tokenizers?', 'training runs?', 'under the hood', 'how we built', 'mixture of experts'])],
  ['lab', words(['study', 'studies', 'research', 'researchers?', 'papers?', 'scientists?', 'experiment', 'survey', 'findings?', 'finds', 'benchmarks?', 'arxiv'])],
  ['drops', words(['launch(?:es|ed)?', 'releases?', 'released', 'unveils?', 'introduces?', 'announces?', 'rolls? out', 'now available', 'debuts?', 'ships?', 'new feature'])],
];

// "raises $" needs the dollar sign right after it, which \b can't end on.
const money = /\b(?:raises|raised) \$|\$\d[\d.,]*\s?(?:million|billion|bn|m)\b/i;

export function sortByKeywords(story: SortableStory): { topic: StoryTopicId; section: SectionId } {
  const text = `${story.title} ${story.description ?? ''}`;
  const topic = TOPIC_RULES.find(([, re]) => re.test(text))?.[0] ?? 'everyday';
  const section =
    SECTION_RULES.find(([id, re]) => (id === 'money' ? re.test(text) || money.test(text) : re.test(text)))?.[0] ?? 'drops';
  return { topic, section };
}
