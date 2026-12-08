import { describe, it, expect } from 'vitest';
import { pickTrendingModel } from './trendingModels';

// Shaped like huggingface.co/api/models?sort=trendingScore (December 2026).
const qwen = {
  id: 'Qwen/Qwen4-35B-A3B',
  likes: 6502,
  private: false,
  tags: ['transformers', 'safetensors', 'qwen4_moe', 'image-text-to-text', 'license:apache-2.0', 'region:us'],
  pipeline_tag: 'image-text-to-text',
};
const gguf = {
  id: 'unsloth/Qwen4-35B-A3B-GGUF',
  likes: 2486,
  private: false,
  tags: ['gguf', 'base_model:Qwen/Qwen4-35B-A3B', 'base_model:quantized:Qwen/Qwen4-35B-A3B', 'license:apache-2.0'],
  pipeline_tag: 'image-text-to-text',
};
const uncensored = { id: 'AtomicChat/Qwen4-35B-Uncensored', likes: 1445, private: false, tags: ['uncensored', 'abliteration'], pipeline_tag: 'text-generation' };
const ergo = { id: 'Amazon-FMR/Ergo', likes: 950, private: false, tags: ['text-generation', 'coding'], pipeline_tag: 'text-generation' };

describe('pickTrendingModel', () => {
  it('takes the top trending model and describes it from its own listing', () => {
    expect(pickTrendingModel([qwen, ergo], [])).toEqual({
      name: 'Qwen/Qwen4-35B-A3B',
      what: 'Vision-language model from Qwen, Apache-2.0 licensed, trending on Hugging Face (6.5k likes).',
      url: 'https://huggingface.co/Qwen/Qwen4-35B-A3B',
    });
  });

  it('skips repacks of another model and uncensored copies', () => {
    expect(pickTrendingModel([gguf, uncensored, ergo], [])?.name).toBe('Amazon-FMR/Ergo');
  });

  it('skips a model picked in the last week, and names a task it has no word for plainly', () => {
    const odd = { id: 'lab/Depth', likes: 40, private: false, tags: [], pipeline_tag: 'depth-estimation' };
    expect(pickTrendingModel([qwen, odd], ['Qwen/Qwen4-35B-A3B'])).toEqual({
      name: 'lab/Depth',
      what: 'Depth estimation model from lab, trending on Hugging Face (40 likes).',
      url: 'https://huggingface.co/lab/Depth',
    });
  });

  it('has nothing when the listing is empty or not a list of models', () => {
    expect(pickTrendingModel([], [])).toBeNull();
    expect(pickTrendingModel({ error: 'rate limited' }, [])).toBeNull();
    expect(pickTrendingModel([{ id: 'no/task', likes: 3, tags: [] }, { id: 'private/one', private: true, pipeline_tag: 'text-generation' }], [])).toBeNull();
  });
});
