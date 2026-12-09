// Benchmark: how well Haiku 5.5 and Sonnet 5.5 file, score and annotate the
// 80 stories in answer-key.json, sent exactly as production sends them
// (noteRequest). Opus 5.5 grades the "why it matters" lines. Costs about $2-4
// a run on the regular API.
//
//   npx vite-node --config vitest.config.ts scripts/benchmark/run.ts [haiku] [sonnet]
//
// Needs ANTHROPIC_API_KEY. Writes every answer and grade to scripts/benchmark/results/.

import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';
import { noteRequest, readResult, storyId, type StoryModel } from '@/core/claudeStoryWriter';
import { markRun, PASS_MARKS, type KeyStory, type LineGrade, type ModelAnswer, type Report } from '@/core/benchmark';
import type { StoryNote } from '@/core/storyNotes';

const HERE = path.join(process.cwd(), 'scripts/benchmark');
const MODELS: Record<string, StoryModel> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5' };
const GRADER = 'claude-opus-5-5';
// $ per million tokens, input / output (regular API, no batch discount)
const PRICE: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};
const CONCURRENCY = 6;

const client = new Anthropic();
const spent: Record<string, number> = {};

function bill(model: string, usage: { input_tokens: number; output_tokens: number }) {
  const [inp, out] = PRICE[model];
  spent[model] = (spent[model] ?? 0) + (usage.input_tokens * inp + usage.output_tokens * out) / 1e6;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    })
  );
  return results;
}

async function answer(model: StoryModel, s: KeyStory): Promise<StoryNote | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const message = await client.messages.create(noteRequest(s, model));
      bill(model, message.usage);
      // Read exactly as a batch result is read in production.
      const read = readResult({ custom_id: storyId(s.url), result: { type: 'succeeded', message } } as never, new Map([[storyId(s.url), s.url]]));
      if (read && 'note' in read) return read.note;
    } catch (error) {
      console.error(`  ${model} failed on "${s.title}":`, (error as Error).message);
    }
  }
  return null;
}

const GRADER_SYSTEM = `You check "why it matters" lines written for an AI news email. Each story has two: one for curious readers who don't build with AI, one for builders who ship AI products. You get the story's headline, outlet and summary, and both lines.

A line passes when all of these hold:
1. Accurate: it invents no specifics (numbers, names, dates, events, product details) and contradicts nothing in the story. Drawing a reasonable, widely understood consequence of the news is the purpose of the line and is fine, even when the summary doesn't spell it out; fail only claims a well-informed editor would call made up or wrong.
2. Right level: the curious line is plain and names how the news touches ordinary people (privacy, money, work, safety, the services they use); the builder line names what changes for people building with AI (cost, capability, tooling, APIs, licensing, compliance, risk) or a practical lesson.
3. Useful and calm: a consequence rather than a restated headline; no filler such as "worth watching"; no hype words; no stacked hedges (one "may" or "could" is fine).
4. Short: one sentence of about 25 words or fewer.
An empty line fails.

Give a one-sentence reason for each verdict.`;

const GRADER_SCHEMA = {
  type: 'object',
  properties: {
    plainPass: { type: 'boolean' },
    plainReason: { type: 'string' },
    builderPass: { type: 'boolean' },
    builderReason: { type: 'string' },
  },
  required: ['plainPass', 'plainReason', 'builderPass', 'builderReason'],
  additionalProperties: false,
} as const;

async function grade(s: KeyStory, note: StoryNote): Promise<LineGrade & { reasons: string[] }> {
  const message = await client.messages.create({
    model: GRADER,
    max_tokens: 4000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: GRADER_SCHEMA } },
    system: GRADER_SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          `Headline: ${s.title}`,
          `Outlet: ${s.source}`,
          `Summary: ${s.summary || '(none)'}`,
          `Curious line: ${note.whyItMatters ?? '(empty)'}`,
          `Builder line: ${note.builderWhy ?? '(empty)'}`,
        ].join('\n'),
      },
    ],
  });
  bill(GRADER, message.usage);
  const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  const g = JSON.parse(text) as { plainPass: boolean; plainReason: string; builderPass: boolean; builderReason: string };
  return { plain: g.plainPass, builder: g.builderPass, reasons: [`curious: ${g.plainReason}`, `builder: ${g.builderReason}`] };
}

const pct = (t: { right: number; total: number }) => (t.total ? `${Math.round((100 * t.right) / t.total)}%` : '–');
const mark = (ok: boolean) => (ok ? '✅' : '❌');

function print(model: string, r: Report) {
  const at = (t: { right: number; total: number }, m: number) => mark(t.total === 0 || t.right / t.total >= m - 1e-9);
  console.log(`\n=== ${model}: ${r.pass ? 'PASS' : 'FAIL'} ===`);
  console.log(
    `Sections ${pct(r.sections)} ${at(r.sections, PASS_MARKS.sections)} · Topics ${pct(r.topics)} ${at(r.topics, PASS_MARKS.topics)} · ` +
      `Junk let through: ${r.junkLetThrough.length} ${mark(r.junkLetThrough.length === 0)} · ` +
      `"Why it matters" ${r.why.right}/${r.why.total} (${pct(r.why)}) ${at(r.why, PASS_MARKS.why)}`
  );
  console.log(`Scores within 1 point: ${pct(r.scoreWithinOne)} · Opinion tags: ${pct(r.opinion)} · Good stories it would drop: ${r.goodDropped.length}`);
  if (r.goodDropped.length) console.log(`  Would drop: ${r.goodDropped.join(' | ')}`);
  if (r.misses.length) console.log(`Misses:\n  ${r.misses.join('\n  ')}`);
}

async function main() {
  const picked = process.argv.slice(2).filter((a) => MODELS[a]);
  const models = (picked.length ? picked : Object.keys(MODELS)).map((m) => MODELS[m]);
  const key = JSON.parse(readFileSync(path.join(HERE, 'answer-key.json'), 'utf8')) as KeyStory[];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  mkdirSync(path.join(HERE, 'results'), { recursive: true });

  for (const model of models) {
    console.log(`\n${model}: filing ${key.length} stories…`);
    const notes = await mapLimit(key, CONCURRENCY, (s) => answer(model, s));
    const answers = new Map<string, ModelAnswer | null>(
      key.map((s, i) => {
        const n = notes[i];
        return [s.url, n ? { section: n.section ?? null, topic: n.topic ?? null, score: n.score ?? null, opinion: n.opinion ?? false } : null];
      })
    );

    console.log(`${model}: grading the lines with ${GRADER}…`);
    const toGrade = key.map((s, i) => ({ s, n: notes[i] })).filter(({ s, n }) => !s.junk && n);
    type Graded = LineGrade & { reasons: string[] };
    const graded = await mapLimit(toGrade, CONCURRENCY, async ({ s, n }): Promise<[string, Graded]> => {
      try {
        return [s.url, await grade(s, n!)];
      } catch (error) {
        console.error(`  grading failed on "${s.title}":`, (error as Error).message);
        return [s.url, { plain: false, builder: false, reasons: ['grading failed'] }];
      }
    });
    const grades = new Map<string, Graded>(graded);

    const report = markRun(key, answers, grades);
    print(model, report);
    writeFileSync(
      path.join(HERE, 'results', `${stamp}-${model}.json`),
      JSON.stringify({ model, report, stories: key.map((s, i) => ({ title: s.title, key: s, note: notes[i], grade: grades.get(s.url) ?? null })) }, null, 1)
    );
  }

  console.log('\nCost of this run:', Object.entries(spent).map(([m, d]) => `${m} $${d.toFixed(2)}`).join(' · '), `· total $${Object.values(spent).reduce((a, b) => a + b, 0).toFixed(2)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
