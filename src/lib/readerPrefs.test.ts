import { describe, it, expect } from 'vitest';
import { applyPreferenceChange, readerPrefs, storiesPerSection } from './readerPrefs';

const NOW = new Date('2026-12-07T10:00:00Z');
const saved = { frequency: 'weekly', dayOfWeek: 'Friday', dayOfMonth: 1 };

describe('readerPrefs', () => {
  it('fills in defaults for older readers who never chose a length or extras', () => {
    expect(readerPrefs(saved)).toMatchObject({ frequency: 'weekly', length: 'standard', extraStories: true, pausedUntil: null });
  });
});

describe('applyPreferenceChange', () => {
  it('pauses for two weeks or a month and keeps the rest of the settings', () => {
    expect(applyPreferenceChange(saved, { pauseDays: 14 }, NOW)).toEqual({ ...saved, pausedUntil: '2026-12-21T10:00:00.000Z' });
    expect(applyPreferenceChange(saved, { pauseDays: 30 }, NOW).pausedUntil).toBe('2027-01-06T10:00:00.000Z');
  });

  it('resumes by clearing the pause', () => {
    const paused = { ...saved, pausedUntil: '2026-12-21T10:00:00.000Z' };
    expect(applyPreferenceChange(paused, { resume: true }, NOW)).toEqual(saved);
  });

  it('sets the length and the extra-stories switch', () => {
    expect(applyPreferenceChange(saved, { length: 'quick', extraStories: false }, NOW)).toEqual({ ...saved, length: 'quick', extraStories: false });
  });
});

describe('storiesPerSection', () => {
  it('gives 3, 5 and 8 stories for quick, standard and deep', () => {
    expect([storiesPerSection('quick'), storiesPerSection('standard'), storiesPerSection('deep')]).toEqual([3, 5, 8]);
  });
});
