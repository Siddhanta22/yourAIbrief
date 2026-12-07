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

  it('turns Claude’s answer into a note for that story', () => {
    expect(readResult(succeeded('{"whyItMatters":"Cheaper chips mean cheaper AI for everyone.","summary":""}'), urls)).toEqual({
      note: { url: URL_A, whyItMatters: 'Cheaper chips mean cheaper AI for everyone.', summary: null, figure: null },
    });
  });

  it('drops a repeated "Why it matters:" label and overlong lines', () => {
    expect(readResult(succeeded('{"whyItMatters":"Why it matters: Faster drug trials.","summary":"A short summary."}'), urls)).toEqual({
      note: { url: URL_A, whyItMatters: 'Faster drug trials.', summary: 'A short summary.', figure: null },
    });
    expect(readResult(succeeded(`{"whyItMatters":"${'word '.repeat(80)}","summary":""}`), urls)).toEqual({
      note: { url: URL_A, whyItMatters: null, summary: null, figure: null },
    });
  });

  it('gives up on refusals and bad requests, and retries server errors, expiry and unreadable output', () => {
    const none = { note: { url: URL_A, whyItMatters: null, summary: null, figure: null } };
    expect(readResult(succeeded('', 'refusal'), urls)).toEqual(none);
    expect(readResult(errored('invalid_request_error'), urls)).toEqual(none);
    expect(readResult(errored('overloaded_error'), urls)).toEqual({ retry: URL_A });
    expect(readResult({ custom_id: storyId(URL_A), result: { type: 'expired' } } as any, urls)).toEqual({ retry: URL_A });
    expect(readResult(succeeded('{"whyItMatters": "cut off', 'max_tokens'), urls)).toEqual({ retry: URL_A });
  });

  it('keeps a figure Claude copied from the story, with its label', () => {
    const text = JSON.stringify({ whyItMatters: 'Fewer junk tracks.', summary: '', figure: '29 million', figureLabel: 'AI songs Tidal is removing' });
    expect(readResult(succeeded(text), urls)).toEqual({
      note: { url: URL_A, whyItMatters: 'Fewer junk tracks.', summary: null, figure: { value: '29 million', label: 'AI songs Tidal is removing' } },
    });
    const none = JSON.stringify({ whyItMatters: 'x', summary: '', figure: '', figureLabel: '' });
    expect(readResult(succeeded(none), urls)).toMatchObject({ note: { figure: null } });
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
    tool: { name: 'Cursor 3', what: 'An AI code editor that can now work through tasks on its own.', story: id(1) },
    quiz: [question(0), question(1), question(2)],
  };
  const answer = (body: unknown, stop_reason = 'end_turn') =>
    ({ custom_id: EXTRAS_ID, result: { type: 'succeeded', message: { stop_reason, content: [{ type: 'text', text: JSON.stringify(body) }] } } }) as any;

  it('turns Claude’s answer into the day’s extras, linked to their stories', () => {
    expect(readExtras(answer(good), stories)).toEqual({
      term: { term: 'open weights', explanation: 'The model files are public, so anyone can run it.', url: 'https://a.test/1' },
      tool: { name: 'Cursor 3', what: 'An AI code editor that can now work through tasks on its own.', url: 'https://b.test/1' },
      quiz: [0, 1, 2].map((n) => ({ question: `Question ${n}?`, choices: ['One', 'Two', 'Three'], answer: 2, explanation: 'Because the story said so.', url: stories[n].url })),
    });
  });

  it('drops a term or tool that its story never mentions, and an empty tool in a quiet week', () => {
    const made = { ...good, term: { ...good.term, term: 'mixture of experts' }, tool: { name: '', what: '', story: '' } };
    expect(readExtras(answer(made), stories)).toMatchObject({ term: null, tool: null });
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
    expect(readExtras(answer(good, 'refusal'), stories)).toEqual({ term: null, tool: null, quiz: null });
    expect(readExtras({ custom_id: EXTRAS_ID, result: { type: 'expired' } } as any, stories)).toBeNull();
    expect(readExtras(answer('not json', 'max_tokens'), stories)).toBeNull();
  });
});
