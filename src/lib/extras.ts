// The small boxes around the stories (a number, a term, a quiz) and the tool
// for Try This. Claude writes them only from stories we already have, and
// each is checked against those stories before it is used.

export interface Term {
  term: string;
  explanation: string;
  url: string; // the story it came up in
}

export interface Tool {
  name: string;
  what: string;
  url: string;
}

export interface QuizQuestion {
  question: string;
  choices: string[]; // three
  answer: number; // index into choices
  explanation: string;
  url: string;
}

// One day's set, written from the past week's stories.
export interface Extras {
  id: string;
  term: Term | null;
  tool: Tool | null; // null in a week with no real launch
  quiz: QuizQuestion[] | null;
}

export type Box = 'number' | 'term' | 'quiz';

// Each box from the newest set that has one (sets newest first). The id is
// the quiz's set, since quiz answers are filed under it.
export function newestOfEach(sets: Extras[]): Extras | null {
  if (sets.length === 0) return null;
  const quizSet = sets.find((s) => s.quiz);
  return {
    id: quizSet?.id ?? sets[0].id,
    term: sets.find((s) => s.term)?.term ?? null,
    tool: sets.find((s) => s.tool)?.tool ?? null,
    quiz: quizSet?.quiz ?? null,
  };
}

// The boxes around the stories, at most two per issue. Daily readers get the
// term on Monday and the quiz on Friday; weekly readers get the quiz and
// monthly readers the term (a month-old quiz would be stale). The number comes
// with any daily or weekly issue that has one; a month's number is old news.
// The tool is no longer a box: it is the issue's Try This.
const DAILY: Record<string, 'term' | 'quiz'> = { Monday: 'term', Friday: 'quiz' };
const OTHER: Record<string, 'term' | 'quiz'> = { weekly: 'quiz', monthly: 'term' };

export function boxesFor(opts: { frequency: string; weekday: string; extras: Extras | null; number: boolean }): Box[] {
  const boxes: Box[] = opts.number && opts.frequency !== 'monthly' ? ['number'] : [];
  const box = opts.frequency === 'daily' ? DAILY[opts.weekday] : OTHER[opts.frequency];
  if (box && opts.extras?.[box]) boxes.push(box);
  return boxes;
}

export interface Figure {
  value: string; // copied from the story, e.g. "$19 million"
  label: string;
}

// The number box: the first story in the issue with a figure that the reader
// can see in its headline or summary, so a number never appears from nowhere.
export function numberOfTheDay(
  stories: { url: string; title: string; summary?: string | null; figure?: Figure | null }[]
): (Figure & { url: string }) | null {
  for (const s of stories) {
    const f = s.figure;
    if (f?.value && `${s.title} ${s.summary ?? ''}`.includes(f.value)) return { value: f.value, label: f.label, url: s.url };
  }
  return null;
}

// UserAnalytics event for a quiz answer: { extrasId, newsletterId, question, choice, correct }.
export const QUIZ_ANSWER = 'quiz_answer';

const MIN_OTHERS = 5;

// A reader's quiz score once all questions are answered, and the share of
// other finishers they beat (only when enough have finished to mean something).
export function quizResult(
  quiz: QuizQuestion[],
  answers: Map<number, number>,
  otherScores: number[]
): { score: number; outOf: number; betterThan: number | null } | null {
  if (quiz.some((_, i) => !answers.has(i))) return null;
  const score = quiz.filter((q, i) => answers.get(i) === q.answer).length;
  const betterThan =
    otherScores.length >= MIN_OTHERS ? Math.round((100 * otherScores.filter((s) => s < score).length) / otherScores.length) : null;
  return { score, outOf: quiz.length, betterThan };
}
