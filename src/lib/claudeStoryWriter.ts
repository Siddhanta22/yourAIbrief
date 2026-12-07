import crypto from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import type { BatchCreateParams, MessageBatchIndividualResponse } from '@anthropic-ai/sdk/resources/messages/batches';
import { z } from 'zod';
import type { BatchOutcome, ExtrasDraft, Headline, StoryInput, StoryNote, StoryWriter } from './storyNotes';

// Writes story notes with Claude through the Message Batches API (half price;
// batches usually finish within the hour, so notes are ready for the next run).
// Batch requests can't carry server-side refusal fallbacks, so a refused story
// simply goes out with its source summary.

export const STORY_MODEL = 'claude-sonnet-5-5';

const SYSTEM = `You write for YourAIbrief, a short daily email of AI news. For one story, you write a "Why it matters" line, and sometimes a one-sentence summary.

Why it matters:
- One sentence, at most 25 words, in plain words. Name one concrete consequence and who it affects: people building with AI, using it at work, investing, or just following it.
- Direct and calm, like Axios. No hype words (revolutionary, game-changing, groundbreaking), no exclamation marks, no emojis, no questions.
- Don't guess at motives or hidden reasons, and don't stack hedges ("could", "may", "suggests"). Skip filler such as "worth watching" or "worth tracking".
- If the story is clearly fun or quirky, a light, dry touch of humour is welcome. Otherwise keep it straight.
- Use only what the headline and summary say. Never add numbers, names, dates or claims that aren't there.
- Don't repeat the headline, and don't start with "This story" or "Why it matters".
- If there is too little to say anything useful, return an empty string.

Summary:
- Only if the source summary is missing or shorter than 15 words: one neutral sentence of what happened, from the headline and summary only.
- Otherwise return an empty string.

Figure:
- If the headline or summary contains one striking number (money raised, a percentage, a count, a size), copy it exactly as written there, for example "$19 million" or "29 million", and give a label of at most 10 words saying what it counts.
- Otherwise, and for dates, versions and model names, return empty strings for both.`;

const SCHEMA = {
  type: 'object',
  properties: {
    whyItMatters: { type: 'string' },
    summary: { type: 'string' },
    figure: { type: 'string' },
    figureLabel: { type: 'string' },
  },
  required: ['whyItMatters', 'summary', 'figure', 'figureLabel'],
  additionalProperties: false,
} as const;

const MAX_WORDS = { whyItMatters: 30, summary: 60, figureLabel: 12, figure: 4 };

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

const answerSchema = z.object({
  whyItMatters: z.string(),
  summary: z.string(),
  figure: z.string().default(''),
  figureLabel: z.string().default(''),
});

function clean(text: string, maxWords: number): string | null {
  const line = text.replace(/^\s*why it matters\s*:\s*/i, '').trim();
  if (!line || line.split(/\s+/).length > maxWords) return null;
  return line;
}

// One batch result: a note to save, a story to retry, or null if it isn't ours.
export function readResult(r: MessageBatchIndividualResponse, urls: Map<string, string>): { note: StoryNote } | { retry: string } | null {
  const url = urls.get(r.custom_id);
  if (!url) return null;
  const none = { note: { url, whyItMatters: null, summary: null, figure: null } };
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
  return {
    note: {
      url,
      whyItMatters: clean(answer.whyItMatters, MAX_WORDS.whyItMatters),
      summary: clean(answer.summary, MAX_WORDS.summary),
      figure: value && label ? { value, label } : null,
    },
  };
}

// The one request per day that writes the extras: AI term, tool and quiz.
export const EXTRAS_ID = 'extras';

const EXTRAS_SYSTEM = `You write the small extras in YourAIbrief, a daily email of AI news, from this week's stories. Each story has an id, an outlet, a headline and a summary. Use only what the stories say; never add facts, numbers or names that aren't there.

Term: one AI term that appears word for word in a story's headline or summary and that a newcomer may not know (for example "open weights", "inference", "agent"). Explain it in one plain sentence of at most 25 words, without jargon. Give the story id.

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
  required: ['term', 'tool', 'quiz'],
  additionalProperties: false,
} as const;

const extrasSchema = z.object({
  term: z.object({ term: z.string(), explanation: z.string(), story: z.string() }),
  tool: z.object({ name: z.string(), what: z.string(), story: z.string() }),
  quiz: z.array(z.object({ question: z.string(), choices: z.array(z.string()), answer: z.number().int(), explanation: z.string(), story: z.string() })),
});

const mentions = (s: StoryInput, words: string) => `${s.title} ${s.summary}`.toLowerCase().includes(words.toLowerCase());

// The day's extras, each checked against its story; null to ask again.
export function readExtras(r: MessageBatchIndividualResponse, known: StoryInput[]): ExtrasDraft | null {
  const res = r.result;
  const none: ExtrasDraft = { term: null, tool: null, quiz: null };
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

  const termStory = byId.get(a.term.story);
  const termText = a.term.term.trim();
  const explanation = clean(a.term.explanation, 30);
  const term = termStory && termText && explanation && mentions(termStory, termText) ? { term: termText, explanation, url: termStory.url } : null;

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

  return { term, tool, quiz };
}

function extrasPrompt(stories: StoryInput[]): string {
  return stories.map((s) => `${headlineId(s.url)} | ${s.source} | ${s.title} | ${s.summary.trim().slice(0, 300) || '(no summary)'}`).join('\n');
}

function prompt(s: StoryInput): string {
  return [`Headline: ${s.title}`, `Outlet: ${s.source}`, `Source summary: ${s.summary.trim() || '(none)'}`].join('\n');
}

export class ClaudeStoryWriter implements StoryWriter {
  constructor(private client = new Anthropic()) {}

  async submit(stories: StoryInput[], headlines: Headline[], extrasFrom?: StoryInput[]): Promise<string> {
    const extras: BatchCreateParams.Request[] = extrasFrom?.length
      ? [
          {
            custom_id: EXTRAS_ID,
            params: {
              model: STORY_MODEL,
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
                model: STORY_MODEL,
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
    const notes: BatchCreateParams.Request[] = stories.map((s) => ({
        custom_id: storyId(s.url),
        params: {
          model: STORY_MODEL,
          max_tokens: 400,
          // One short sentence needs no thinking; this is how Sonnet 5.5 turns it off.
          thinking: { type: 'between_tools' },
          output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
          system: SYSTEM,
          messages: [{ role: 'user', content: prompt(s) }],
        },
      }));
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
