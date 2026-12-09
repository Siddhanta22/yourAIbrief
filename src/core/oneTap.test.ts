import { describe, it, expect } from 'vitest';
import { oneTap } from './oneTap';

const onSchedule = { pausedUntil: null, dayOfWeek: 'Tuesday' };
const paused = { pausedUntil: '2026-12-20T00:00:00Z', dayOfWeek: 'Tuesday' };

describe('oneTap', () => {
  it('turns each button in our emails into exactly one small change', () => {
    expect(oneTap('quick', null, onSchedule)).toMatchObject({ change: { length: 'quick' } });
    expect(oneTap('deep', null, onSchedule)).toMatchObject({ change: { length: 'deep' } });
    expect(oneTap('builder', null, onSchedule)).toMatchObject({ change: { level: 'builder' } });
    expect(oneTap('pause14', null, onSchedule)).toMatchObject({ change: { pauseDays: 14 } });
    expect(oneTap('pause30', null, onSchedule)).toMatchObject({ change: { pauseDays: 30 } });
    expect(oneTap('weekly', null, onSchedule)).toMatchObject({ change: { frequency: 'weekly' } });
  });

  it('sets one topic up or down, and only a real topic', () => {
    expect(oneTap('add', 'science', onSchedule)).toMatchObject({ topicSettings: { science: 'more' } });
    expect(oneTap('less', 'policy', onSchedule)).toMatchObject({ topicSettings: { policy: 'less' } });
    expect(oneTap('add', 'not-a-topic', onSchedule)).toBeNull();
    expect(oneTap('less', null, onSchedule)).toBeNull();
  });

  it('brings a paused brief back when the reader says keep it coming, or switches to weekly', () => {
    expect(oneTap('stay', null, paused)).toMatchObject({ change: { resume: true } });
    expect(oneTap('stay', null, onSchedule)).toMatchObject({ change: {} });
    expect(oneTap('weekly', null, paused)).toMatchObject({ change: { frequency: 'weekly', resume: true } });
  });

  it('says what happened, in the reader’s words', () => {
    expect(oneTap('weekly', null, onSchedule)?.done).toBe('Done. You’ll get one brief every Tuesday.');
    expect(oneTap('pause14', null, onSchedule)?.done).toBe('Paused for 2 weeks. It starts again on its own.');
  });

  it('knows nothing else: names, times, emails and unknown buttons are refused', () => {
    for (const action of ['name', 'email', 'delete', 'time', '', 'QUICK']) expect(oneTap(action, null, onSchedule)).toBeNull();
  });
});
