import { describe, it, expect } from 'vitest';
import { applyPreferenceChange, preferenceChangeSchema, readerPrefs, shownSections } from './readerPrefs';

const NOW = new Date('2026-12-07T10:00:00Z');
const saved = { frequency: 'weekly', dayOfWeek: 'Friday', dayOfMonth: 1 };

describe('readerPrefs', () => {
  it('fills in defaults for older readers who never chose a length or extras', () => {
    expect(readerPrefs(saved)).toMatchObject({ frequency: 'weekly', length: 'standard', level: 'curious', pausedUntil: null });
  });

  it('shows every section but Under the Hood to curious readers, and Under the Hood too to builders', () => {
    expect(shownSections(readerPrefs(saved))).toEqual(['drops', 'money', 'rulebook', 'lab', 'lightning', 'try']);
    expect(shownSections(readerPrefs({ ...saved, level: 'builder' }))).toEqual(['drops', 'money', 'rulebook', 'lab', 'hood', 'lightning', 'try']);
  });

  it('keeps a reader’s own section switches, whatever their level', () => {
    const prefs = readerPrefs({ ...saved, sections: { rulebook: false, hood: true, lightning: false } });
    expect(shownSections(prefs)).toEqual(['drops', 'money', 'lab', 'hood', 'try']);
    expect(shownSections(readerPrefs({ ...saved, level: 'builder', sections: { hood: false } }))).not.toContain('hood');
  });

  it('keeps the Lightning Round off for a reader who turned off "extra stories" before sections existed', () => {
    expect(shownSections(readerPrefs({ ...saved, extraStories: false }))).not.toContain('lightning');
    expect(shownSections(readerPrefs({ ...saved, extraStories: false, sections: { lightning: true } }))).toContain('lightning');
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

  it('sets the length and the level', () => {
    expect(applyPreferenceChange(saved, { length: 'quick', level: 'builder' }, NOW)).toEqual({ ...saved, length: 'quick', level: 'builder' });
  });

  it('switches sections on and off, keeping the switches it wasn’t given', () => {
    const once = applyPreferenceChange(saved, { sections: { lab: false } }, NOW);
    expect(applyPreferenceChange(once, { sections: { hood: true } }, NOW)).toEqual({ ...saved, sections: { lab: false, hood: true } });
  });

  it('refuses to leave fewer than 2 sections on', () => {
    const two = { ...saved, sections: { drops: false, money: false, rulebook: false, lab: false } };
    expect(() => applyPreferenceChange(two, { sections: { lightning: false } }, NOW)).toThrow('at least 2 sections');
  });

  it('checks the sections only when a change touches them', () => {
    const one = { ...saved, sections: { drops: false, money: false, rulebook: false, lab: false, lightning: false } };
    expect(applyPreferenceChange(one, { resume: true }, NOW)).toEqual(one);
    expect(() => applyPreferenceChange(one, { level: 'curious' }, NOW)).toThrow('at least 2 sections');
  });
});


describe('preferenceChangeSchema', () => {
  it('accepts a change to only some sections', () => {
    expect(preferenceChangeSchema.safeParse({ sections: { lab: false } }).success).toBe(true);
  });

  it('rejects an unknown section', () => {
    expect(preferenceChangeSchema.safeParse({ sections: { nope: true } }).success).toBe(false);
  });
});
