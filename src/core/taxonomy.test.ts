import { describe, it, expect } from 'vitest';
import { storyLabel } from './taxonomy';

describe('storyLabel', () => {
  it('names a story by its section’s emoji and its topic, as the homepage cards show it', () => {
    expect(storyLabel({ topic: 'chips', section: 'money' })).toBe('💰 Chips & Energy');
    expect(storyLabel({ topic: 'models', section: 'hood' })).toBe('🔧 Models & Labs');
  });

  it('falls back to the topic alone, or plain “AI”, for a story not filed yet', () => {
    expect(storyLabel({ topic: 'robots', section: null })).toBe('Robots & Physical AI');
    expect(storyLabel({ topic: 'startups', section: 'drops' })).toBe('🚀 AI');
    expect(storyLabel({})).toBe('AI');
  });
});
