import { describe, it, expect } from 'vitest';
import { GROUPS_ID, headlineId, readGroups, readResult, storyId } from './claudeStoryWriter';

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
      note: { url: URL_A, whyItMatters: 'Cheaper chips mean cheaper AI for everyone.', summary: null },
    });
  });

  it('drops a repeated "Why it matters:" label and overlong lines', () => {
    expect(readResult(succeeded('{"whyItMatters":"Why it matters: Faster drug trials.","summary":"A short summary."}'), urls)).toEqual({
      note: { url: URL_A, whyItMatters: 'Faster drug trials.', summary: 'A short summary.' },
    });
    expect(readResult(succeeded(`{"whyItMatters":"${'word '.repeat(80)}","summary":""}`), urls)).toEqual({
      note: { url: URL_A, whyItMatters: null, summary: null },
    });
  });

  it('gives up on refusals and bad requests, and retries server errors, expiry and unreadable output', () => {
    const none = { note: { url: URL_A, whyItMatters: null, summary: null } };
    expect(readResult(succeeded('', 'refusal'), urls)).toEqual(none);
    expect(readResult(errored('invalid_request_error'), urls)).toEqual(none);
    expect(readResult(errored('overloaded_error'), urls)).toEqual({ retry: URL_A });
    expect(readResult({ custom_id: storyId(URL_A), result: { type: 'expired' } } as any, urls)).toEqual({ retry: URL_A });
    expect(readResult(succeeded('{"whyItMatters": "cut off', 'max_tokens'), urls)).toEqual({ retry: URL_A });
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

