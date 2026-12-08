import type { Tool } from './extras';

// Builders' Try This: the day's top trending model on Hugging Face, described
// only from its own listing (task, maker, licence, likes), so nothing is made up.

export const TRENDING_MODELS_URL = 'https://huggingface.co/api/models?sort=trendingScore&limit=30';

// A model picked this recently isn't picked again: the top of the list moves slowly.
export const REPEAT_AFTER_DAYS = 7;

const TASKS: Record<string, string> = {
  'text-generation': 'Text-generation',
  'image-text-to-text': 'Vision-language',
  'text-to-image': 'Image-generation',
  'image-to-image': 'Image-editing',
  'text-to-video': 'Video-generation',
  'image-to-video': 'Video-generation',
  'text-to-speech': 'Text-to-speech',
  'automatic-speech-recognition': 'Speech-recognition',
  'feature-extraction': 'Embedding',
  'sentence-similarity': 'Embedding',
};

// Only the well-known open licences are worth naming.
const LICENSES: Record<string, string> = { 'apache-2.0': 'Apache-2.0', mit: 'MIT', 'cc-by-4.0': 'CC-BY-4.0' };

// Quantised or merged repacks of another model, and copies with the safety training removed.
const SKIPPED_TAG = /^(?:base_model:(?:quantized|merge|adapter):|gguf$|uncensored$|abliterat)/i;

interface Listing {
  id?: unknown;
  likes?: unknown;
  private?: unknown;
  tags?: unknown;
  pipeline_tag?: unknown;
}

const likesText = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

// The first model in trending order that is an original, public, has a task,
// and wasn't picked recently. `listing` is the API's JSON as parsed.
export function pickTrendingModel(listing: unknown, recentlyPicked: string[]): Tool | null {
  if (!Array.isArray(listing)) return null;
  for (const m of listing as Listing[]) {
    if (typeof m?.id !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(m.id) || m.private === true) continue;
    if (typeof m.pipeline_tag !== 'string' || !m.pipeline_tag) continue;
    const tags = Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === 'string') : [];
    if (tags.some((t) => SKIPPED_TAG.test(t)) || recentlyPicked.includes(m.id)) continue;

    const task = TASKS[m.pipeline_tag] ?? m.pipeline_tag.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const license = tags.flatMap((t) => (t.startsWith('license:') ? [LICENSES[t.slice('license:'.length)]] : [])).find(Boolean);
    const likes = typeof m.likes === 'number' ? m.likes : 0;
    const maker = m.id.split('/')[0];
    return {
      name: m.id,
      what: `${task} model from ${maker}${license ? `, ${license} licensed` : ''}, trending on Hugging Face (${likesText(likes)} likes).`,
      url: `https://huggingface.co/${m.id}`,
    };
  }
  return null;
}
