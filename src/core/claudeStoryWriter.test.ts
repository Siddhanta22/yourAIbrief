import { describe, it, expect } from 'vitest';
import { EXTRAS_ID, GROUPS_ID, headlineId, readExtras, readGroups, readResult, storyId } from './claudeStoryWriter';

const URL_A = 'https://news.example/a?x=1';

const succeeded = (text: string, stop_reason = 'end_turn') =>
  ({ custom_id: storyId(URL_A), result: { type: 'succeeded', message: { stop_reason, content: [{ type: 'text', text }] } } }) as any;
const errored = (type: string) => ({ custom_id: storyId(URL_A), result: { type: 'errored', error: { type: 'error', error: { type, message: 'x' } } } }) as any;

describe('storyId', () => {
  it('is a valid batch id for any URL, and the same each time', () => {
    const long = `https://news.example/${'a'.repeat(500)}?q=1&r=2`;
    expect(storyId(long)).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(storyId(long)).toBe(storyId(long));
    expect(storyId(URL_A)).not.toBe(storyId(long));
  });
});

describe('readResult', () => {
  const urls = new Map([[storyId(URL_A), URL_A]]);
  // A note with nothing in it: what a story gets when Claude can't help.
  const empty = { url: URL_A, whyItMatters: null, builderWhy: null, summary: null, figure: null, section: null, topic: null, score: null, opinion: false, otherSide: null };
  const full = {
    section: 'drops',
    topic: 'models',
    score: 4,
    opinion: false,
    whyItMatters: 'Cheaper chips mean cheaper AI for everyone.',
    builderWhy: 'Per-token prices drop, so long-context agents get cheaper to run.',
    otherSide: '',
    summary: '',
    figure: '',
    figureLabel: '',
  };
  const answer = (over: Record<string, unknown> = {}) => succeeded(JSON.stringify({ ...full, ...over }));

  it('turns Claude’s answer into a note for that story: where it goes, how good it is, and both lines', () => {
    expect(readResult(answer(), urls)).toEqual({
      note: {
        ...empty,
        section: 'drops',
        topic: 'models',
        score: 4,
        whyItMatters: 'Cheaper chips mean cheaper AI for everyone.',
        builderWhy: 'Per-token prices drop, so long-context agents get cheaper to run.',
      },
    });
  });

  it('keeps a low score, since that is what keeps junk out of issues', () => {
    expect(readResult(answer({ score: 1 }), urls)).toMatchObject({ note: { score: 1 } });
  });

  it('leaves out a section, topic or score that isn’t one of ours, so the keyword sorting stays', () => {
    expect(readResult(answer({ section: 'gossip', topic: 'crypto', score: 7 }), urls)).toMatchObject({
      note: { section: null, topic: null, score: null, whyItMatters: full.whyItMatters },
    });
    expect(readResult(answer({ score: 0 }), urls)).toMatchObject({ note: { score: null } });
    expect(readResult(answer({ score: 3.5 }), urls)).toMatchObject({ note: { score: null } });
  });

  it('keeps "the other side" only on opinion pieces', () => {
    const counter = 'Others argue open models make misuse easier to study, not harder.';
    expect(readResult(answer({ opinion: true, otherSide: counter }), urls)).toMatchObject({ note: { opinion: true, otherSide: counter } });
    expect(readResult(answer({ opinion: false, otherSide: counter }), urls)).toMatchObject({ note: { opinion: false, otherSide: null } });
  });

  it('drops a repeated "Why it matters:" label and overlong lines, at both levels', () => {
    expect(readResult(answer({ whyItMatters: 'Why it matters: Faster drug trials.', builderWhy: 'why it matters:  Smaller eval sets.', summary: 'A short summary.' }), urls)).toMatchObject({
      note: { whyItMatters: 'Faster drug trials.', builderWhy: 'Smaller eval sets.', summary: 'A short summary.' },
    });
    expect(readResult(answer({ whyItMatters: 'word '.repeat(80), builderWhy: 'word '.repeat(80) }), urls)).toMatchObject({
      note: { whyItMatters: null, builderWhy: null },
    });
  });

  it('gives up on refusals and bad requests, and retries server errors, expiry and unreadable output', () => {
    expect(readResult(succeeded('', 'refusal'), urls)).toEqual({ note: empty });
    expect(readResult(errored('invalid_request_error'), urls)).toEqual({ note: empty });
    expect(readResult(errored('overloaded_error'), urls)).toEqual({ retry: URL_A });
    expect(readResult({ custom_id: storyId(URL_A), result: { type: 'expired' } } as any, urls)).toEqual({ retry: URL_A });
    expect(readResult(succeeded('{"whyItMatters": "cut off', 'max_tokens'), urls)).toEqual({ retry: URL_A });
  });

  it('keeps a figure Claude copied from the story, with its label', () => {
    expect(readResult(answer({ figure: '29 million', figureLabel: 'AI songs Tidal is removing' }), urls)).toMatchObject({
      note: { figure: { value: '29 million', label: 'AI songs Tidal is removing' } },
    });
    expect(readResult(answer(), urls)).toMatchObject({ note: { figure: null } });
  });

  it('ignores results for stories it didn’t send', () => {
    expect(readResult({ ...succeeded('{}'), custom_id: 'someone-else' }, urls)).toBeNull();
  });
});

describe('readGroups', () => {
  const known = ['https://a.test/1', 'https://b.test/1', 'https://c.test/1', 'https://d.test/1'];
  const answer = (groups: string[][], stop_reason = 'end_turn') =>
    ({ custom_id: GROUPS_ID, result: { type: 'succeeded', message: { stop_reason, content: [{ type: 'text', text: JSON.stringify({ groups }) }] } } }) as any;
  const id = (n: number) => headlineId(known[n]);

  it('maps Claude’s groups of headline ids back to stories', () => {
    expect(readGroups(answer([[id(0), id(2)], [id(1), id(3)]]), known)).toEqual([
      [known[0], known[2]],
      [known[1], known[3]],
    ]);
  });

  it('drops unknown ids, lone stories, and a story listed twice', () => {
    expect(readGroups(answer([[id(0), 'made-up'], [id(1), id(2)], [id(2), id(3)]]), known)).toEqual([[known[1], known[2]]]);
  });

  it('treats a refusal or an error as no groups this time', () => {
    expect(readGroups(answer([[id(0), id(1)]], 'refusal'), known)).toEqual([]);
    expect(readGroups({ custom_id: GROUPS_ID, result: { type: 'expired' } } as any, known)).toEqual([]);
  });
});


describe('readExtras', () => {
  const stories = [
    { url: 'https://a.test/1', title: 'Meta releases open weights for Llama 5', source: 'The Verge', summary: 'Anyone can download it.' },
    { url: 'https://b.test/1', title: 'Cursor 3 launches with background agents', source: 'TechCrunch', summary: 'The editor now runs tasks alone.' },
    { url: 'https://c.test/1', title: 'Tidal removes 29 million AI songs', source: 'Ars Technica', summary: '' },
    { url: 'https://d.test/1', title: 'DeepSeek cuts serving costs with a smaller KV cache', source: 'The Decoder', summary: 'Long chats get cheaper.' },
  ];
  const id = (n: number) => headlineId(stories[n].url);
  const question = (n: number, extra = {}) => ({
    question: `Question ${n}?`,
    choices: ['One', 'Two', 'Three'],
    answer: 2,
    explanation: 'Because the story said so.',
    story: id(n),
    ...extra,
  });
  const good = {
    term: { term: 'open weights', explanation: 'The model files are public, so anyone can run it.', story: id(0) },
    builderTerm: { term: 'KV cache', explanation: 'Stored attention keys and values, so each new token skips recomputing the prompt.', story: id(3) },
    tool: { name: 'Cursor 3', what: 'An AI code editor that can now work through tasks on its own.', story: id(1) },
    quiz: [question(0), question(1), question(2)],
  };
  const answer = (body: unknown, stop_reason = 'end_turn') =>
    ({ custom_id: EXTRAS_ID, result: { type: 'succeeded', message: { stop_reason, content: [{ type: 'text', text: JSON.stringify(body) }] } } }) as any;

  it('turns Claude’s answer into the day’s extras, linked to their stories', () => {
    expect(readExtras(answer(good), stories)).toEqual({
      term: { term: 'open weights', explanation: 'The model files are public, so anyone can run it.', url: 'https://a.test/1' },
      builderTerm: { term: 'KV cache', explanation: 'Stored attention keys and values, so each new token skips recomputing the prompt.', url: 'https://d.test/1' },
      tool: { name: 'Cursor 3', what: 'An AI code editor that can now work through tasks on its own.', url: 'https://b.test/1' },
      quiz: [0, 1, 2].map((n) => ({ question: `Question ${n}?`, choices: ['One', 'Two', 'Three'], answer: 2, explanation: 'Because the story said so.', url: stories[n].url })),
    });
  });

  it('drops a term or tool that its story never mentions, and an empty tool in a quiet week', () => {
    const made = { ...good, term: { ...good.term, term: 'mixture of experts' }, builderTerm: { ...good.builderTerm, term: 'speculative decoding' }, tool: { name: '', what: '', story: '' } };
    expect(readExtras(answer(made), stories)).toMatchObject({ term: null, builderTerm: null, tool: null });
  });

  it('drops a builder term that only repeats the plain one', () => {
    const same = { ...good, builderTerm: { ...good.term, explanation: 'Weights anyone can download and run.' } };
    expect(readExtras(answer(same), stories)!.builderTerm).toBeNull();
  });

  it('drops the whole quiz unless there are three sound questions', () => {
    const two = { ...good, quiz: [question(0), question(1)] };
    const badAnswer = { ...good, quiz: [question(0), question(1), question(2, { answer: 3 })] };
    const sameChoices = { ...good, quiz: [question(0), question(1), question(2, { choices: ['One', 'One', 'Two'] })] };
    const unknownStory = { ...good, quiz: [question(0), question(1), question(2, { story: 'made-up' })] };
    const sameStory = { ...good, quiz: [question(0), question(1), question(2, { story: id(1) })] };
    const sameQuestion = { ...good, quiz: [question(0), question(1), question(2, { question: 'Question 1?' })] };
    for (const body of [two, badAnswer, sameChoices, unknownStory, sameStory, sameQuestion]) expect(readExtras(answer(body), stories)!.quiz).toBeNull();
  });

  it('settles for no extras on a refusal, and asks again after an error or unreadable output', () => {
    expect(readExtras(answer(good, 'refusal'), stories)).toEqual({ term: null, builderTerm: null, tool: null, quiz: null });
    expect(readExtras({ custom_id: EXTRAS_ID, result: { type: 'expired' } } as any, stories)).toBeNull();
    expect(readExtras(answer('not json', 'max_tokens'), stories)).toBeNull();
  });
});
