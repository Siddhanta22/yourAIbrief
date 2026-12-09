// Marks a model's filing of the benchmark stories against the answer key
// (scripts/benchmark), to choose between Haiku and Sonnet. Junk stories only
// count for whether they were kept out; everything else counts for where it
// was filed and how well its "why it matters" lines read.

export interface KeyStory {
  url: string;
  title: string;
  source: string;
  summary: string;
  sections: string[]; // acceptable answers, best first
  topics: string[];
  score: number;
  junk: boolean; // must never reach a reader
  opinion: boolean;
}

export interface ModelAnswer {
  section: string | null;
  topic: string | null;
  score: number | null;
  opinion: boolean;
}

export interface LineGrade {
  plain: boolean;
  builder: boolean;
}

export interface Tally {
  right: number;
  total: number;
}

export interface Report {
  sections: Tally;
  topics: Tally;
  why: Tally;
  scoreWithinOne: Tally;
  opinion: Tally;
  junkLetThrough: string[]; // junk scored 3 or more: it would be sent
  goodDropped: string[]; // good stories scored below 3: they would be lost
  misses: string[];
  pass: boolean;
}

export const PASS_MARKS = { sections: 0.9, topics: 0.85, why: 0.9 };
const SENT_FROM = 3;

const tally = (right: number, total: number): Tally => ({ right, total });
const reaches = (t: Tally, mark: number) => t.total === 0 || t.right / t.total >= mark - 1e-9;

export function markRun(key: KeyStory[], answers: Map<string, ModelAnswer | null>, grades: Map<string, LineGrade>): Report {
  const real = key.filter((s) => !s.junk);
  const misses: string[] = [];
  let sections = 0;
  let topics = 0;
  let why = 0;
  let within = 0;
  let opinion = 0;
  const goodDropped: string[] = [];
  const junkLetThrough: string[] = [];

  for (const s of key) {
    const a = answers.get(s.url) ?? null;
    // In production a story without a score is sent, so junk left unscored got through.
    if (s.junk && (a?.score ?? SENT_FROM) >= SENT_FROM) {
      junkLetThrough.push(s.title);
      misses.push(`${s.title}: ${a?.score ? `scored ${a.score}` : 'not scored'}, key says junk`);
    }
    if (!a) {
      if (!s.junk) misses.push(`${s.title}: no answer`);
      continue;
    }
    if (a.score !== null && Math.abs(a.score - s.score) <= 1) within++;
    if (a.opinion === s.opinion) opinion++;
    if (s.junk) continue;
    if (a.section && s.sections.includes(a.section)) sections++;
    else misses.push(`${s.title}: section ${a.section}, key says ${s.sections.join(' or ')}`);
    if (a.topic && s.topics.includes(a.topic)) topics++;
    else misses.push(`${s.title}: topic ${a.topic}, key says ${s.topics.join(' or ')}`);
    if (a.score !== null && a.score < SENT_FROM && s.score >= SENT_FROM) goodDropped.push(s.title);
    const g = grades.get(s.url);
    why += (g?.plain ? 1 : 0) + (g?.builder ? 1 : 0);
  }

  const report = {
    sections: tally(sections, real.length),
    topics: tally(topics, real.length),
    why: tally(why, real.length * 2),
    scoreWithinOne: tally(within, key.length),
    opinion: tally(opinion, key.length),
    junkLetThrough,
    goodDropped,
    misses,
  };
  const pass =
    reaches(report.sections, PASS_MARKS.sections) &&
    reaches(report.topics, PASS_MARKS.topics) &&
    reaches(report.why, PASS_MARKS.why) &&
    junkLetThrough.length === 0;
  return { ...report, pass };
}
