import { describe, expect, it } from 'vitest';
import { markRun, type KeyStory, type ModelAnswer } from './benchmark';

const key = (n: number, over: Partial<KeyStory> = {}): KeyStory => ({
  url: `https://x.test/${n}`,
  title: `Story ${n}`,
  source: 'X',
  summary: '',
  sections: ['drops'],
  topics: ['models'],
  score: 4,
  junk: false,
  opinion: false,
  ...over,
});

const right = (k: KeyStory, over: Partial<ModelAnswer> = {}): ModelAnswer => ({
  section: k.sections[0],
  topic: k.topics[0],
  score: k.score,
  opinion: k.opinion,
  ...over,
});

const allGood = (stories: KeyStory[]) => new Map(stories.map((s) => [s.url, { plain: true, builder: true }]));

describe('markRun', () => {
  it('passes a model that gets everything right', () => {
    const stories = Array.from({ length: 10 }, (_, i) => key(i));
    const report = markRun(stories, new Map(stories.map((s) => [s.url, right(s)])), allGood(stories));
    expect(report).toMatchObject({ sections: { right: 10, total: 10 }, topics: { right: 10, total: 10 }, junkLetThrough: [], why: { right: 20, total: 20 }, pass: true });
  });

  it('accepts either answer where the key allows two', () => {
    const s = key(0, { sections: ['rulebook', 'money'], topics: ['work', 'policy'] });
    const report = markRun([s], new Map([[s.url, right(s, { section: 'money', topic: 'policy' })]]), allGood([s]));
    expect(report.sections.right).toBe(1);
    expect(report.topics.right).toBe(1);
  });

  it('passes at exactly 90% of sections and 85% of topics, and fails just under', () => {
    const stories = Array.from({ length: 20 }, (_, i) => key(i));
    const answers = (wrongSections: number, wrongTopics: number) =>
      new Map(stories.map((s, i) => [s.url, right(s, { ...(i < wrongSections ? { section: 'lab' } : {}), ...(i < wrongTopics ? { topic: 'chips' } : {}) })]));
    expect(markRun(stories, answers(2, 3), allGood(stories)).pass).toBe(true); // 90%, 85%
    expect(markRun(stories, answers(3, 0), allGood(stories)).pass).toBe(false); // 85% sections
    expect(markRun(stories, answers(0, 4), allGood(stories)).pass).toBe(false); // 80% topics
  });

  it('fails a model that lets a single junk story through, however good the rest', () => {
    const stories = [...Array.from({ length: 9 }, (_, i) => key(i)), key(9, { junk: true, score: 1 })];
    const answers = new Map(stories.map((s) => [s.url, right(s)]));
    answers.set(stories[9].url, right(stories[9], { score: 3 }));
    const report = markRun(stories, answers, allGood(stories));
    expect(report.junkLetThrough).toEqual(['Story 9']);
    expect(report.pass).toBe(false);
  });

  it('leaves junk out of the section, topic and line marks, since it never reaches a reader', () => {
    const stories = [key(0), key(1, { junk: true, score: 1 })];
    const answers = new Map([
      [stories[0].url, right(stories[0])],
      [stories[1].url, right(stories[1], { section: 'lab', topic: 'chips' })],
    ]);
    const report = markRun(stories, answers, allGood(stories));
    expect(report.sections).toMatchObject({ right: 1, total: 1 });
    expect(report.topics).toMatchObject({ right: 1, total: 1 });
    expect(report.why.total).toBe(2);
  });

  it('counts a story the model gave no answer for as wrong', () => {
    const stories = [key(0)];
    const report = markRun(stories, new Map([[stories[0].url, null]]), new Map());
    expect(report.sections).toMatchObject({ right: 0, total: 1 });
    expect(report.why).toMatchObject({ right: 0, total: 2 });
  });

  it('counts junk left unscored as let through, since an unscored story is sent', () => {
    const stories = [key(0, { junk: true, score: 1, title: 'Unscored ad' }), key(1, { junk: true, score: 1, title: 'Unanswered ad' })];
    const answers = new Map<string, ModelAnswer | null>([
      [stories[0].url, { section: null, topic: null, score: null, opinion: false }],
      [stories[1].url, null],
    ]);
    expect(markRun(stories, answers, new Map()).junkLetThrough).toEqual(['Unscored ad', 'Unanswered ad']);
  });

  it('fails when fewer than 90% of the "why it matters" lines pass the grader', () => {
    const stories = Array.from({ length: 10 }, (_, i) => key(i));
    const answers = new Map(stories.map((s) => [s.url, right(s)]));
    const grades = allGood(stories);
    grades.set(stories[0].url, { plain: false, builder: true });
    grades.set(stories[1].url, { plain: true, builder: false });
    expect(markRun(stories, answers, grades)).toMatchObject({ why: { right: 18, total: 20 }, pass: true });
    grades.set(stories[2].url, { plain: false, builder: true });
    expect(markRun(stories, answers, grades)).toMatchObject({ why: { right: 17, total: 20 }, pass: false });
  });

  it('reports scores within a point, opinion tags and good stories it would drop, without failing on them', () => {
    const stories = [key(0, { score: 5 }), key(1, { score: 4, opinion: true })];
    const answers = new Map([
      [stories[0].url, right(stories[0], { score: 2 })],
      [stories[1].url, right(stories[1], { score: 3, opinion: false })],
    ]);
    const report = markRun(stories, answers, allGood(stories));
    expect(report.scoreWithinOne).toMatchObject({ right: 1, total: 2 });
    expect(report.opinion).toMatchObject({ right: 1, total: 2 });
    expect(report.goodDropped).toEqual(['Story 0']);
    expect(report.pass).toBe(true);
  });

  it('lists each miss with what the model chose and what the key says', () => {
    const s = key(0, { title: 'Gulf states test AI on local customs', sections: ['rulebook'], topics: ['policy'] });
    const report = markRun([s], new Map([[s.url, right(s, { topic: 'everyday' })]]), allGood([s]));
    expect(report.misses).toEqual(['Gulf states test AI on local customs: topic everyday, key says policy']);
  });
});
