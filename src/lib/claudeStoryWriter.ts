import crypto from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import type { BatchCreateParams, MessageBatchIndividualResponse } from '@anthropic-ai/sdk/resources/messages/batches';
import { z } from 'zod';
import type { BatchOutcome, Headline, StoryInput, StoryNote, StoryWriter } from './storyNotes';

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
- Otherwise return an empty string.`;

const SCHEMA = {
  type: 'object',
  properties: {
    whyItMatters: { type: 'string' },
    summary: { type: 'string' },
  },
  required: ['whyItMatters', 'summary'],
  additionalProperties: false,
} as const;

const MAX_WORDS = { whyItMatters: 30, summary: 60 };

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

const answerSchema = z.object({ whyItMatters: z.string(), summary: z.string() });

function clean(text: string, maxWords: number): string | null {
  const line = text.replace(/^\s*why it matters\s*:\s*/i, '').trim();
  if (!line || line.split(/\s+/).length > maxWords) return null;
  return line;
}

// One batch result: a note to save, a story to retry, or null if it isn't ours.
export function readResult(r: MessageBatchIndividualResponse, urls: Map<string, string>): { note: StoryNote } | { retry: string } | null {
  const url = urls.get(r.custom_id);
  if (!url) return null;
  const none = { note: { url, whyItMatters: null, summary: null } };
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
  return {
    note: { url, whyItMatters: clean(answer.whyItMatters, MAX_WORDS.whyItMatters), summary: clean(answer.summary, MAX_WORDS.summary) },
  };
}

function prompt(s: StoryInput): string {
  return [`Headline: ${s.title}`, `Outlet: ${s.source}`, `Source summary: ${s.summary.trim() || '(none)'}`].join('\n');
}

export class ClaudeStoryWriter implements StoryWriter {
  constructor(private client = new Anthropic()) {}

  async submit(stories: StoryInput[], headlines: Headline[]): Promise<string> {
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
    const batch = await this.client.messages.batches.create({ requests: [...grouping, ...notes] });
    return batch.id;
  }

  async collect(batchId: string, urls: string[], known: string[]): Promise<BatchOutcome> {
    const batch = await this.client.messages.batches.retrieve(batchId);
    if (batch.processing_status !== 'ended') return { status: 'running' };
    const ids = new Map(urls.map((u) => [storyId(u), u]));
    const notes: StoryNote[] = [];
    const retry: string[] = [];
    let groups: string[][] = [];
    const seen = new Set<string>();
    for await (const r of await this.client.messages.batches.results(batchId)) {
      if (r.custom_id === GROUPS_ID) {
        groups = readGroups(r, known);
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
    return { status: 'ended', notes, retry, groups };
  }
}
