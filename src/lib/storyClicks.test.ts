import { describe, it, expect } from 'vitest';
import { clickedStory } from './storyClicks';

const sections = [
  { id: 'research', category: 'research', articles: [{ title: 'Protein model', url: 'https://a.test/1', source: 'a.test' }] },
  { id: 'whats-popping', category: 'misc', articles: [{ title: 'Funding round', url: 'https://b.test/2', source: 'b.test', category: 'startups' }] },
];

describe('clickedStory', () => {
  it('finds the clicked story and the topic it was filed under', () => {
    expect(clickedStory(sections, 'https://a.test/1')).toEqual({ title: 'Protein model', url: 'https://a.test/1', topic: 'research', source: 'a.test', section: null });
  });

  it('uses the story’s own topic for extra stories outside the reader’s topics', () => {
    expect(clickedStory(sections, 'https://b.test/2')?.topic).toBe('startups');
  });

  it('files a story in the new email under its own topic, whatever section it sits in', () => {
    const issue = [
      { id: 'money', category: 'money', articles: [{ title: 'Nvidia earnings', url: 'https://c.test/3', source: 'c.test', category: 'ai-news', topic: 'chips' }] },
      { id: 'try', category: 'try', articles: [{ title: 'Gemini Live', url: 'https://d.test/4', source: 'd.test', category: 'misc' }] },
    ];
    expect(clickedStory(issue, 'https://c.test/3')?.topic).toBe('chips');
    expect(clickedStory(issue, 'https://d.test/4')?.topic).toBe('misc');
  });

  it('notes the section a story was filed in, so technical reading can be told apart', () => {
    const issue = [
      { id: 'lightning', category: 'lightning', articles: [{ title: 'New attention kernel', url: 'https://e.test/5', source: 'e.test', topic: 'models', section: 'hood' }] },
      { id: 'drops', category: 'drops', articles: [{ title: 'Old issue story', url: 'https://f.test/6', source: 'f.test', topic: 'models' }] },
    ];
    expect(clickedStory(issue, 'https://e.test/5')?.section).toBe('hood');
    expect(clickedStory(issue, 'https://f.test/6')?.section).toBeNull();
  });

  it('returns null for a link that was not in the issue, or a malformed issue', () => {
    expect(clickedStory(sections, 'https://elsewhere.test')).toBeNull();
    expect(clickedStory('not sections', 'https://a.test/1')).toBeNull();
  });

  it('counts a click on another outlet’s coverage as reading that story', () => {
    const covered = [{ id: 'research', category: 'research', articles: [{ title: 'Protein model', url: 'https://a.test/1', source: 'a.test', alsoCoveredBy: [{ source: 'Wired', url: 'https://w.test/9' }] }] }];
    expect(clickedStory(covered, 'https://w.test/9')).toEqual({ title: 'Protein model', url: 'https://w.test/9', topic: 'research', source: 'Wired', section: null });
  });
});

