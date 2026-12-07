import { describe, it, expect } from 'vitest';
import { categorizeArticle } from './categorize';
import { TOPIC_IDS } from './topics';

const article = (title: string, source = 'Reuters') => ({ title, description: '', source });

describe('categorizeArticle', () => {
  it('keeps big-company AI stories as general AI news instead of dropping them', () => {
    expect(categorizeArticle(article('Nvidia unveils next-gen AI chips'))).toBe('ai-news');
    expect(categorizeArticle(article('Meta releases open-source Llama model'))).toBe('ai-news');
    expect(categorizeArticle(article('OpenAI launches new app for ChatGPT users'))).toBe('ai-news');
  });

  it('always returns one of the topics a subscriber can pick', () => {
    const titles = [
      'Google DeepMind wins math olympiad',
      'What happens when AI agents talk to each other',
      'AI tool boosts productivity for remote teams',
    ];
    for (const t of titles) expect(TOPIC_IDS).toContain(categorizeArticle(article(t)));
  });

  it('files stories under the matching topic', () => {
    expect(categorizeArticle(article('EU passes landmark AI Act regulation'))).toBe('policy');
    expect(categorizeArticle(article('AI startup raises $50M Series A'))).toBe('startups');
    expect(categorizeArticle(article('Researchers publish paper on LLM reasoning'))).toBe('research');
    expect(categorizeArticle(article('Bitcoin miners pivot to AI data centers'))).toBe('crypto');
    expect(categorizeArticle(article('AI model spots early signs of cancer in scans'))).toBe('healthtech');
    expect(categorizeArticle(article('Waymo expands self-driving robotaxi service'))).toBe('autonomous');
    expect(categorizeArticle(article('Schools roll out AI tutors for students'))).toBe('edtech');
    expect(categorizeArticle(article('Banks deploy AI to catch payment fraud'))).toBe('fintech');
    expect(categorizeArticle(article('Opinion: the AI bubble is not what you think'))).toBe('opinion');
  });

  it('matches whole words only', () => {
    // "flaw" contains "law", "happens" contains "app", "learning" is not education.
    expect(categorizeArticle(article('AI flaw exposes user data'))).toBe('ai-news');
    expect(categorizeArticle(article('Machine learning reshapes retail supply chains'))).toBe('ai-news');
    expect(categorizeArticle(article('Metadata leak hits AI chatbot'))).toBe('ai-news');
  });

  it('lets the headline decide over the outlet', () => {
    // TechCrunch used to force everything into Startups.
    expect(categorizeArticle(article('EU passes landmark AI Act regulation', 'TechCrunch'))).toBe('policy');
  });
});
