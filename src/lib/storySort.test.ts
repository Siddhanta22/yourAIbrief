import { describe, expect, it } from 'vitest';
import { sortByKeywords } from './storySort';

const sort = (title: string, description = '') => sortByKeywords({ title, description });

describe('sortByKeywords', () => {
  it('files a security story about encryption under Safety & Security, not money or crypto', () => {
    expect(sort('Hackers exploit an encryption flaw in AI chat apps')).toEqual({ topic: 'safety', section: 'drops' });
  });

  it('files a funding round under Business & Markets in Follow the Money', () => {
    expect(sort('Coding startup Cursor raises $900 million at a $9 billion valuation')).toEqual({ topic: 'business', section: 'money' });
  });

  it('files a model launch under Models & Labs in Fresh Drops', () => {
    expect(sort('OpenAI releases GPT-6 with a 2 million token context window')).toEqual({ topic: 'models', section: 'drops' });
  });

  it('files a regulator’s move under Policy & Power in the Rulebook', () => {
    expect(sort('EU regulators open an investigation under the AI Act')).toEqual({ topic: 'policy', section: 'rulebook' });
  });

  it('files a court case about a lab in the Rulebook, keeping the lab as its topic', () => {
    expect(sort('Authors win a copyright lawsuit against Anthropic')).toEqual({ topic: 'models', section: 'rulebook' });
  });

  it('files research findings in Lab Notes', () => {
    expect(sort('Study finds AI models detect early pancreatic cancer in CT scans')).toEqual({ topic: 'science', section: 'lab' });
  });

  it('files engineering detail Under the Hood', () => {
    expect(sort('How we cut inference latency in half with speculative decoding', 'A look at the open-weights model and its kernels.')).toMatchObject({ section: 'hood' });
  });

  it('sorts data centres and power into Chips & Energy', () => {
    expect(sort('Microsoft signs a nuclear power deal for its AI data centres')).toMatchObject({ topic: 'chips' });
  });

  it('sorts robots, agents, jobs and culture into their own topics', () => {
    expect(sort('Figure’s humanoid robot starts work in a BMW factory').topic).toBe('robots');
    expect(sort('Claude Code gets background agents that open pull requests').topic).toBe('agents');
    expect(sort('AI is shrinking entry-level jobs for graduates').topic).toBe('work');
    expect(sort('Hollywood actors push back on AI likeness in films').topic).toBe('culture');
  });

  it('files a story it can place nowhere else under Everyday AI in Fresh Drops', () => {
    expect(sort('Something happened with AI today')).toEqual({ topic: 'everyday', section: 'drops' });
  });

  it('reads whole words only, so "raises concerns" is not a funding round', () => {
    expect(sort('Google’s new assistant raises concerns among parents').section).not.toBe('money');
  });
});
