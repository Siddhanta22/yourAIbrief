import crypto from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import type { BatchCreateParams, MessageBatchIndividualResponse } from '@anthropic-ai/sdk/resources/messages/batches';
import { z } from 'zod';
import { SECTION_IDS, STORY_SECTIONS, STORY_TOPICS, STORY_TOPIC_IDS, isSectionId, isStoryTopicId } from './taxonomy';
import type { BatchOutcome, ExtrasDraft, Headline, StoryInput, StoryNote, StoryWriter } from './storyNotes';

// Writes story notes with Claude through the Message Batches API (half price;
// batches usually finish within the hour, so notes are ready for the next run).
// Batch requests can't carry server-side refusal fallbacks, so a refused story
// simply goes out with its source summary.

// Chosen by the benchmark (scripts/benchmark), December 2026: Sonnet's lines
// cleared the bar (91% on stories it would send) and Haiku's didn't (80%).
// About $6-10 a month at 40-80 stories a day through the Batch API.
export const STORY_MODEL = 'claude-sonnet-5-5';
export type StoryModel = 'claude-haiku-5-5' | 'claude-sonnet-5-5';
// The day's extras and the same-news grouping: two requests a run, where judgement matters more than price.
const SUPPORT_MODEL = 'claude-sonnet-5-5';

const list = (items: readonly { id: string; label: string; description: string }[]) =>
  items.map((i) => `- ${i.id}: ${i.label}. ${i.description}`).join('\n');

export const STORY_SYSTEM = `You file and annotate stories for YourAIbrief, an email of AI news read at two levels: "curious" readers who follow AI but don't build with it, and "builders" who make products with AI. For one story you get its headline, outlet and the source's summary. Never add specifics the story doesn't contain: numbers, names, dates, events or product details. Drawing the plain, widely understood consequence of the news is your job; inventing facts is not.

Section: where the story belongs in the email. Pick the one that best fits what happened, not what it mentions.
${list(STORY_SECTIONS)}
A launch with technical detail is drops; pick hood only when the engineering itself is the story. A study about a company's product is lab. A lawsuit or regulator's move is rulebook even when it is about money.

Topic: what the story is about, for readers who want more or less of a subject.
${list(STORY_TOPICS)}
Pick the subject the story is mainly about: a lawsuit against OpenAI over news articles is models; a hospital using AI is science; a chip export ban is chips.

Score: how much this story deserves a reader's time, from 1 to 5. First ask whether the story is about AI. If AI is absent or incidental (a cyberattack, a telecom rule, a political story where AI plays no part), score 1 however important the news.
- 5: major news most people following AI will hear about this week, or a rare original insight.
- 4: solid news or analysis with something new and concrete.
- 3: worth a line: real but minor news, or a decent take.
- 2: thin: a rewritten press release, a company's own customer story (a client explaining how it uses the company's product) or roundup of its announcements, generic thought leadership with no news, a product update few will notice, a rumour.
- 1: not news: an ad, a sponsored post, an SEO explainer, a listicle, a giveaway, or not about AI at all.
Judge substance, originality and how much it will matter in a week, not the outlet's fame.

Opinion: true when the piece mainly argues a view (an essay, column, op-ed or opinionated analysis), false for reporting and announcements.

Why it matters, curious (whyItMatters): plain words, no jargon. Say how the news touches ordinary people: their privacy, money, work, safety, or the apps and services they use. Don't just restate what happened.
Why it matters, builder (builderWhy): for someone shipping AI products: what changes for their cost, capabilities, tooling, APIs, licensing, compliance or risk, or the practical lesson to take. Technical terms are fine.
For both:
- Exactly one sentence of 25 words or fewer. Count them.
- State the consequence plainly. At most one hedge word in the whole sentence ("may", "could", "potentially"); never two. Skip filler such as "worth watching" or "should watch for".
  Not this: "Robots may get tested in simulation first, which could make them safer and cheaper."
  This: "Robot makers can test more in simulation before building anything, which cuts the cost of new robots."
- Direct and calm, like Axios. No hype words (revolutionary, game-changing, groundbreaking), no exclamation marks, no emojis, no questions.
- Don't guess at motives or hidden reasons. Don't repeat the headline, and don't start with "This story" or "Why it matters".
- If the story is clearly fun or quirky, a light, dry touch of humour is welcome. Otherwise keep it straight.
- Write both lines for every story you score 3 or more; if the angle for one level is thin, give the most useful takeaway at that level. Leave a line empty only for stories you score 1 or 2.

Other side (otherSide): only for opinion pieces, one sentence of at most 25 words with the strongest fair counterpoint, starting "Others argue" or "Critics say". Otherwise an empty string.

Summary: only if the source summary is missing or shorter than 15 words, one neutral sentence of what happened. Otherwise an empty string.

Figure: if the headline or summary contains one striking number (money raised, a percentage, a count, a size), copy just the number with its unit or currency exactly as written, for example "$19 million", "29 million", "40%" or "7.2", never the thing it counts (that goes in the label), with a label of at most 10 words saying what it counts. Otherwise, and for dates, versions and model names, empty strings for both.`;

const SCHEMA = {
  type: 'object',
  properties: {
    section: { type: 'string', enum: [...SECTION_IDS] },
    topic: { type: 'string', enum: [...STORY_TOPIC_IDS] },
    score: { type: 'integer', enum: [1, 2, 3, 4, 5] },
    opinion: { type: 'boolean' },
    whyItMatters: { type: 'string' },
    builderWhy: { type: 'string' },
    otherSide: { type: 'string' },
    summary: { type: 'string' },
    figure: { type: 'string' },
    figureLabel: { type: 'string' },
  },
  required: ['section', 'topic', 'score', 'opinion', 'whyItMatters', 'builderWhy', 'otherSide', 'summary', 'figure', 'figureLabel'],
  additionalProperties: false,
} as const;

const MAX_WORDS = { whyItMatters: 30, builderWhy: 30, otherSide: 32, summary: 60, figureLabel: 12, figure: 4 };

// Batch ids allow only [a-zA-Z0-9_-]{1,64}, so a story is known by a hash of its URL.
export function storyId(url: string): string {
  return crypto.createHash('sha256').update(url).digest('base64url');
}

// The one request per batch that groups headlines reporting the same news.
export const GROUPS_ID = 'same-news';

const GROUPS_SYSTEM = `You help an AI news email avoid repeating itself. You get recent headlines, each with an id and an outlet.

Group the headlines that report the same news event: the same announcement, launch, paper, deal, lawsuit, hearing or incident. Different outlets often word the same event very differently; group them anyway.

Do not group headlines that only share a company, person or topic. Two different developments in one saga (for example a hearing, and later a lawsuit about it) are separate events.

Most headlines belong to no group; leave them out. Each group has at least two ids, and an id appears in at most one group.`;

const GROUPS_SCHEMA = {
  type: 'object',
  properties: { groups: { type: 'array', items: { type: 'array', items: { type: 'string' } } } },
  required: ['groups'],
  additionalProperties: false,
} as const;

// A short id for a headline in the grouping request (fewer tokens than a URL).
export function headlineId(url: string): string {
  return storyId(url).slice(0, 10);
}

const groupsSchema = z.object({ groups: z.array(z.array(z.string())) });

export function readGroups(r: MessageBatchIndividualResponse, known: string[]): string[][] {
  const res = r.result;
  if (res.type !== 'succeeded' || res.message.stop_reason !== 'end_turn') return [];
  let parsed: z.infer<typeof groupsSchema>;
  try {
    parsed = groupsSchema.parse(JSON.parse(res.message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')));
  } catch {
    return [];
  }
  const byId = new Map(known.map((u) => [headlineId(u), u]));
  const used = new Set<string>();
  const groups: string[][] = [];
  for (const ids of parsed.groups) {
    const urls = [...new Set(ids.map((id) => byId.get(id)).filter((u): u is string => !!u))];
    if (urls.length < 2 || urls.some((u) => used.has(u))) continue;
    urls.forEach((u) => used.add(u));
    groups.push(urls);
  }
  return groups;
}

// Loose on purpose: a field that is missing or not one of ours is left out of
// the note rather than throwing the whole answer away.
const answerSchema = z.object({
  section: z.unknown(),
  topic: z.unknown(),
  score: z.unknown(),
  opinion: z.boolean().default(false),
  whyItMatters: z.string(),
  builderWhy: z.string().default(''),
  otherSide: z.string().default(''),
  summary: z.string(),
  figure: z.string().default(''),
  figureLabel: z.string().default(''),
});

const EMPTY_NOTE = { whyItMatters: null, builderWhy: null, summary: null, figure: null, section: null, topic: null, score: null, opinion: false, otherSide: null };

function clean(text: string, maxWords: number): string | null {
  const line = text.replace(/^\s*why it matters\s*:\s*/i, '').trim();
  if (!line || line.split(/\s+/).length > maxWords) return null;
  return line;
}

// One batch result: a note to save, a story to retry, or null if it isn't ours.
export function readResult(r: MessageBatchIndividualResponse, urls: Map<string, string>): { note: StoryNote } | { retry: string } | null {
  const url = urls.get(r.custom_id);
  if (!url) return null;
  // A refusal or bad request leaves the story unscored, so it goes out with the
  // keyword sorting, as when Claude is down. Dropping refusals would also lose
  // real security news that safety checks sometimes decline.
  const none = { note: { url, ...EMPTY_NOTE } };
  const res = r.result;
  if (res.type === 'expired' || res.type === 'canceled') return { retry: url };
  if (res.type === 'errored') return res.error.error.type === 'invalid_request_error' ? none : { retry: url };
  if (res.message.stop_reason === 'refusal') return none;
  const text = res.message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  let answer: z.infer<typeof answerSchema>;
  try {
    answer = answerSchema.parse(JSON.parse(text));
  } catch {
    return { retry: url };
  }
  const value = clean(answer.figure, MAX_WORDS.figure);
  const label = clean(answer.figureLabel, MAX_WORDS.figureLabel);
  const score = Number.isInteger(answer.score) && (answer.score as number) >= 1 && (answer.score as number) <= 5 ? (answer.score as number) : null;
  return {
    note: {
      url,
      whyItMatters: clean(answer.whyItMatters, MAX_WORDS.whyItMatters),
      builderWhy: clean(answer.builderWhy, MAX_WORDS.builderWhy),
      summary: clean(answer.summary, MAX_WORDS.summary),
      figure: value && label ? { value, label } : null,
      section: isSectionId(answer.section) ? answer.section : null,
      topic: isStoryTopicId(answer.topic) ? answer.topic : null,
      score,
      opinion: answer.opinion,
      otherSide: answer.opinion ? clean(answer.otherSide, MAX_WORDS.otherSide) : null,
    },
  };
}

// The one request per day that writes the extras: AI term (plain and builder), tool and quiz.
export const EXTRAS_ID = 'extras';

const EXTRAS_SYSTEM = `You write the small extras in YourAIbrief, a daily email of AI news, from this week's stories. Each story has an id, an outlet, a headline and a summary. Use only what the stories say; never add facts, numbers or names that aren't there.

Term: one AI term that appears word for word in a story's headline or summary and that a newcomer may not know (for example "open weights", "inference", "agent"). Explain it in one plain sentence of at most 25 words, without jargon. Give the story id.

Builder term: a second, more technical term that appears word for word in a story's headline or summary, one that people who build AI products would want explained precisely (for example "KV cache", "mixture of experts", "quantization", "context window"). Not the same as the first term. Explain it in one sentence of at most 25 words; technical words are fine. Give the story id. If no story has such a term, return empty strings.

Tool: one new AI tool, app or product that launched this week and that readers can try, named exactly as in the story, with one sentence of at most 20 words saying what it does. Give the story id. If no story is about such a launch, return empty strings.

Quiz: three multiple-choice questions on three different stories, favouring the biggest news. Each has three short choices, exactly one right; the wrong ones are plausible but clearly wrong from the story. Give the index of the right choice (0, 1 or 2), mixing positions across questions, a one-sentence explanation of at most 25 words, and the story id. Keep it light, never a trick.`;

const EXTRAS_SCHEMA = {
  type: 'object',
  properties: {
    term: {
      type: 'object',
      properties: { term: { type: 'string' }, explanation: { type: 'string' }, story: { type: 'string' } },
      required: ['term', 'explanation', 'story'],
      additionalProperties: false,
    },
    builderTerm: {
      type: 'object',
      properties: { term: { type: 'string' }, explanation: { type: 'string' }, story: { type: 'string' } },
      required: ['term', 'explanation', 'story'],
      additionalProperties: false,
    },
    tool: {
      type: 'object',
      properties: { name: { type: 'string' }, what: { type: 'string' }, story: { type: 'string' } },
      required: ['name', 'what', 'story'],
      additionalProperties: false,
    },
    quiz: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          choices: { type: 'array', items: { type: 'string' } },
          answer: { type: 'integer' },
          explanation: { type: 'string' },
          story: { type: 'string' },
        },
        required: ['question', 'choices', 'answer', 'explanation', 'story'],
        additionalProperties: false,
      },
    },
  },
  required: ['term', 'builderTerm', 'tool', 'quiz'],
  additionalProperties: false,
} as const;

const termSchema = z.object({ term: z.string(), explanation: z.string(), story: z.string() });
const extrasSchema = z.object({
  term: termSchema,
  builderTerm: termSchema.optional(), // answers to requests sent before builder terms existed have none

  tool: z.object({ name: z.string(), what: z.string(), story: z.string() }),
  quiz: z.array(z.object({ question: z.string(), choices: z.array(z.string()), answer: z.number().int(), explanation: z.string(), story: z.string() })),
});

const mentions = (s: StoryInput, words: string) => `${s.title} ${s.summary}`.toLowerCase().includes(words.toLowerCase());

// The day's extras, each checked against its story; null to ask again.
export function readExtras(r: MessageBatchIndividualResponse, known: StoryInput[]): ExtrasDraft | null {
  const res = r.result;
  const none: ExtrasDraft = { term: null, builderTerm: null, tool: null, quiz: null };
  if (res.type === 'expired' || res.type === 'canceled') return null;
  if (res.type === 'errored') return res.error.error.type === 'invalid_request_error' ? none : null;
  if (res.message.stop_reason === 'refusal') return none;
  let a: z.infer<typeof extrasSchema>;
  try {
    a = extrasSchema.parse(JSON.parse(res.message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')));
  } catch {
    return null;
  }
  const byId = new Map(known.map((s) => [headlineId(s.url), s]));

  // A term counts only if its story really uses it.
  const checkedTerm = (t: z.infer<typeof termSchema> | undefined) => {
    const story = t && byId.get(t.story);
    const text = t?.term.trim();
    const explanation = t && clean(t.explanation, 30);
    return story && text && explanation && mentions(story, text) ? { term: text, explanation, url: story.url } : null;
  };
  const term = checkedTerm(a.term);
  const builderTerm = checkedTerm(a.builderTerm);

  const toolStory = byId.get(a.tool.story);
  const name = a.tool.name.trim();
  const what = clean(a.tool.what, 30);
  const tool = toolStory && name && what && mentions(toolStory, name) ? { name, what, url: toolStory.url } : null;

  const questions = a.quiz.map((q) => {
    const story = byId.get(q.story);
    const choices = q.choices.map((c) => c.trim());
    const question = clean(q.question, 35);
    const why = clean(q.explanation, 35);
    const sound = story && question && why && choices.length === 3 && choices.every(Boolean) && new Set(choices).size === 3 && q.answer >= 0 && q.answer < 3;
    return sound ? { question, choices, answer: q.answer, explanation: why, url: story.url } : null;
  });
  const sound = questions.filter((q): q is NonNullable<typeof q> => !!q);
  const varied = new Set(sound.map((q) => q.url)).size === 3 && new Set(sound.map((q) => q.question)).size === 3;
  const quiz = questions.length === 3 && sound.length === 3 && varied ? sound : null;

  const repeats = builderTerm && term && builderTerm.term.toLowerCase() === term.term.toLowerCase();
  return { term, builderTerm: repeats ? null : builderTerm, tool, quiz };
}

function extrasPrompt(stories: StoryInput[]): string {
  return stories.map((s) => `${headlineId(s.url)} | ${s.source} | ${s.title} | ${s.summary.trim().slice(0, 300) || '(no summary)'}`).join('\n');
}

function prompt(s: StoryInput): string {
  return [`Headline: ${s.title}`, `Outlet: ${s.source}`, `Source summary: ${s.summary.trim() || '(none)'}`].join('\n');
}

// One story's request. The benchmark sends the same one, so it tests what runs here.
export function noteRequest(s: StoryInput, model: StoryModel = STORY_MODEL) {
  return {
    model,
    max_tokens: 800,
    // Short answers need no thinking. Sonnet 5.5 turns it off with between_tools, Haiku 5.5 with disabled.
    thinking: model === 'claude-haiku-5-5' ? ({ type: 'disabled' } as const) : ({ type: 'between_tools' } as const),
    output_config: { effort: 'low' as const, format: { type: 'json_schema' as const, schema: SCHEMA } },
    system: STORY_SYSTEM,
    messages: [{ role: 'user' as const, content: prompt(s) }],
  };
}

export class ClaudeStoryWriter implements StoryWriter {
  constructor(private client = new Anthropic()) {}

  async submit(stories: StoryInput[], headlines: Headline[], extrasFrom?: StoryInput[]): Promise<string> {
    const extras: BatchCreateParams.Request[] = extrasFrom?.length
      ? [
          {
            custom_id: EXTRAS_ID,
            params: {
              model: SUPPORT_MODEL,
              max_tokens: 4000,
              // A fair quiz takes a little thought.
              output_config: { effort: 'medium', format: { type: 'json_schema', schema: EXTRAS_SCHEMA } },
              system: EXTRAS_SYSTEM,
              messages: [{ role: 'user', content: extrasPrompt(extrasFrom) }],
            },
          },
        ]
      : [];
    const grouping: BatchCreateParams.Request[] =
      headlines.length < 2
        ? []
        : [
            {
              custom_id: GROUPS_ID,
              params: {
                model: SUPPORT_MODEL,
                max_tokens: 4000,
                // Comparing many headlines benefits from a little thought.
                output_config: { effort: 'medium', format: { type: 'json_schema', schema: GROUPS_SCHEMA } },
                system: GROUPS_SYSTEM,
                messages: [
                  { role: 'user', content: headlines.map((h) => `${headlineId(h.url)} | ${h.source} | ${h.title}`).join('\n') },
                ],
              },
            },
          ];
    const notes: BatchCreateParams.Request[] = stories.map((s) => ({ custom_id: storyId(s.url), params: noteRequest(s) }));
    const batch = await this.client.messages.batches.create({ requests: [...extras, ...grouping, ...notes] });
    return batch.id;
  }

  async collect(batchId: string, urls: string[], known: StoryInput[]): Promise<BatchOutcome> {
    const batch = await this.client.messages.batches.retrieve(batchId);
    if (batch.processing_status !== 'ended') return { status: 'running' };
    const ids = new Map(urls.map((u) => [storyId(u), u]));
    const notes: StoryNote[] = [];
    const retry: string[] = [];
    let groups: string[][] = [];
    let extras: ExtrasDraft | null = null; // also when the batch didn't ask; the caller only reads it if it did
    const seen = new Set<string>();
    for await (const r of await this.client.messages.batches.results(batchId)) {
      if (r.custom_id === GROUPS_ID) {
        groups = readGroups(r, known.map((s) => s.url));
        continue;
      }
      if (r.custom_id === EXTRAS_ID) {
        extras = readExtras(r, known);
        continue;
      }
      const read = readResult(r, ids);
      if (!read) continue;
      if ('note' in read) {
        notes.push(read.note);
        seen.add(read.note.url);
      } else {
        retry.push(read.retry);
        seen.add(read.retry);
      }
    }
    // A story with no result line at all is retried too.
    retry.push(...urls.filter((u) => !seen.has(u)));
    return { status: 'ended', notes, retry, groups, extras };
  }
}
