import type { TopicId } from './topics';

export interface CategorizableArticle {
  title: string;
  description?: string | null;
}

// Checked in order; the first topic with a whole-word match wins. Anything
// that matches nothing is general AI news. Nothing is ever dropped here.
const RULES: [TopicId, string[]][] = [
  ['opinion', ['opinion', 'op-ed', 'editorial', 'commentary', 'viewpoint', 'column']],
  ['policy', ['regulations?', 'regulators?', 'regulate', 'laws?', 'lawmakers?', 'legislation', 'ai act', 'ethics', 'ethical', 'governance', 'compliance', 'privacy', 'gdpr', 'senate', 'congress', 'copyright', 'lawsuits?', 'court']],
  ['crypto', ['crypto', 'cryptocurrency', 'blockchain', 'bitcoin', 'ethereum', 'web3', 'defi', 'nfts?', 'stablecoins?']],
  ['fintech', ['fintech', 'banks?', 'banking', 'payments?', 'fraud', 'stripe', 'paypal', 'visa', 'mastercard', 'insurers?', 'insurance', 'lenders?']],
  ['startups', ['startups?', 'start-ups?', 'founders?', 'funding', 'raises', 'raised', 'venture', 'seed round', 'series [a-d]', 'valuation', 'unicorn', 'ipo']],
  ['healthtech', ['health', 'healthcare', 'medical', 'medicine', 'hospitals?', 'patients?', 'biotech', 'drugs?', 'cancer', 'diseases?', 'clinical', 'pharma', 'genomics']],
  ['autonomous', ['autonomous', 'self-driving', 'driverless', 'robots?', 'robotics', 'robotaxis?', 'humanoids?', 'drones?', 'waymo']],
  ['edtech', ['edtech', 'education', 'educational', 'schools?', 'students?', 'teachers?', 'classrooms?', 'universit(?:y|ies)', 'tutors?', 'tutoring', 'coursera', 'udemy', 'duolingo']],
  ['research', ['research', 'researchers?', 'papers?', 'study', 'studies', 'scientists?', 'arxiv', 'breakthroughs?']],
];

const MATCHERS = RULES.map(([topic, terms]) => [topic, new RegExp(`\\b(?:${terms.join('|')})\\b`, 'i')] as const);

export function categorizeArticle(article: CategorizableArticle): TopicId {
  const text = `${article.title} ${article.description ?? ''}`;
  for (const [topic, re] of MATCHERS) {
    if (re.test(text)) return topic;
  }
  return 'ai-news';
}
