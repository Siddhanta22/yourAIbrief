import { describe, it, expect } from 'vitest';
import { boxesFor, newestOfEach, numberOfTheDay, quizResult, type Extras } from './extras';

const story = (n: number, extra: Record<string, unknown> = {}) => ({
  url: `https://n.test/${n}`,
  title: `Story ${n}`,
  summary: 'Plain summary.',
  ...extra,
});

const q = (n: number) => ({ question: `Q${n}?`, choices: ['a', 'b', 'c'], answer: 1, explanation: 'Because.', url: `https://n.test/${n}` });
const EXTRAS: Extras = {
  id: 'x1',
  term: { term: 'Open weights', explanation: 'The model files are public.', url: 'https://n.test/1' },
  tool: { name: 'Cursor 3', what: 'An AI code editor.', url: 'https://n.test/2' },
  quiz: [q(1), q(2), q(3)],
};

describe('boxesFor', () => {
  it('gives daily readers the tool on Monday, the term on Wednesday and the quiz on Friday', () => {
    expect(boxesFor({ frequency: 'daily', weekday: 'Monday', extras: EXTRAS })).toEqual(['tool']);
    expect(boxesFor({ frequency: 'daily', weekday: 'Wednesday', extras: EXTRAS })).toEqual(['term']);
    expect(boxesFor({ frequency: 'daily', weekday: 'Friday', extras: EXTRAS })).toEqual(['quiz']);
    expect(boxesFor({ frequency: 'daily', weekday: 'Tuesday', extras: EXTRAS })).toEqual([]);
  });

  it('gives weekly readers the quiz and monthly readers the term, whatever the day', () => {
    expect(boxesFor({ frequency: 'weekly', weekday: 'Monday', extras: EXTRAS })).toEqual(['quiz']);
    expect(boxesFor({ frequency: 'monthly', weekday: 'Friday', extras: EXTRAS })).toEqual(['term']);
  });

  it('leaves a box out when there is nothing for it, such as a week with no real launch', () => {
    const quiet = { ...EXTRAS, tool: null, quiz: null };
    expect(boxesFor({ frequency: 'daily', weekday: 'Monday', extras: quiet })).toEqual([]);
    expect(boxesFor({ frequency: 'weekly', weekday: 'Monday', extras: quiet })).toEqual([]);
    expect(boxesFor({ frequency: 'daily', weekday: 'Wednesday', extras: null })).toEqual([]);
  });
});

describe('numberOfTheDay', () => {
  it('takes the first story, in issue order, whose figure appears in what the reader sees', () => {
    const stories = [
      story(1),
      story(2, { figure: { value: '$19 million', label: 'raised by an encryption startup' } }),
      story(3, { title: 'Tidal removes 29 million AI songs', figure: { value: '29 million', label: 'AI songs removed by Tidal' } }),
    ];
    expect(numberOfTheDay(stories)).toEqual({ value: '29 million', label: 'AI songs removed by Tidal', url: 'https://n.test/3' });
  });

  it('accepts a figure found in the summary, and none at all when no story has one', () => {
    const inSummary = story(4, { summary: 'About 85,000 AI songs hit Tidal daily.', figure: { value: '85,000', label: 'AI songs uploaded a day' } });
    expect(numberOfTheDay([inSummary])?.value).toBe('85,000');
    expect(numberOfTheDay([story(1), story(2)])).toBeNull();
  });
});

describe('quizResult', () => {
  const quiz = [q(1), q(2), q(3)]; // the right answer is choice 1 each time

  it('waits until all three are answered', () => {
    expect(quizResult(quiz, new Map([[0, 1]]), [])).toBeNull();
  });

  it('scores the reader and says how many finishers they beat, once enough others have finished', () => {
    const mine = new Map([[0, 1], [1, 1], [2, 0]]); // 2 of 3
    const others = [0, 1, 1, 2, 3, 3]; // other finishers' scores
    expect(quizResult(quiz, mine, others)).toEqual({ score: 2, outOf: 3, betterThan: 50 });
  });

  it('leaves out the comparison while fewer than five others have finished', () => {
    expect(quizResult(quiz, new Map([[0, 1], [1, 1], [2, 1]]), [1, 2])).toEqual({ score: 3, outOf: 3, betterThan: null });
  });
});

describe('newestOfEach', () => {
  it('takes each box from the newest set that has one, so a failed day doesn’t hide yesterday’s quiz', () => {
    const today: Extras = { id: 'today', term: { ...EXTRAS.term!, term: 'Inference' }, tool: null, quiz: null };
    expect(newestOfEach([today, EXTRAS])).toEqual({ id: 'x1', term: today.term, tool: EXTRAS.tool, quiz: EXTRAS.quiz });
    expect(newestOfEach([])).toBeNull();
  });
});
