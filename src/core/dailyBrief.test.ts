import { describe, it, expect } from 'vitest';
import { briefDay, dailyStories, dayTopics, mergeDay } from './dailyBrief';

const story = (n: number, publishedAt: string, outlets = 0, topic = 'models') => ({
  url: `https://n.test/${n}`,
  title: `Story ${n}`,
  summary: 'Source summary.',
  source: 'TechCrunch',
  topic,
  publishedAt: new Date(publishedAt),
  alsoCoveredBy: Array.from({ length: outlets }, (_, i) => ({ source: `Outlet ${i}`, url: `https://o.test/${n}/${i}` })),
});

describe('dayTopics', () => {
  it('lists the topics a day’s stories are filed under, in the brief’s own topic order, for the filter buttons', () => {
    const day = dailyStories(
      [story(1, '2026-12-07T08:00:00Z', 0, 'robots'), story(2, '2026-12-07T09:00:00Z', 0, 'chips'), story(3, '2026-12-07T10:00:00Z', 0, 'robots')],
      '2026-12-07',
      new Map()
    );
    expect(dayTopics(day)).toEqual([
      { id: 'chips', label: 'Chips & Energy' },
      { id: 'robots', label: 'Robots & Physical AI' },
    ]);
  });

  it('leaves out stories saved before they had a topic', () => {
    expect(dayTopics([{ topic: undefined }, { topic: 'startups' }] as never)).toEqual([]);
  });
});

describe('dailyStories', () => {
  it('keeps the stories published that UTC day, most covered first, then newest', () => {
    const pool = [
      story(1, '2026-12-07T08:00:00Z'),
      story(2, '2026-12-07T23:59:00Z', 2),
      story(3, '2026-12-06T23:59:00Z', 9),
      story(4, '2026-12-07T15:00:00Z'),
      story(5, '2026-12-08T00:00:00Z', 9),
    ];
    expect(dailyStories(pool, '2026-12-07', new Map()).map((s) => s.url)).toEqual(['https://n.test/2', 'https://n.test/4', 'https://n.test/1']);
  });

  it('adds Claude’s line and a better summary where there is a note, and caps the list', () => {
    const pool = Array.from({ length: 40 }, (_, i) => story(i, '2026-12-07T10:00:00Z'));
    const notes = new Map([['https://n.test/0', { whyItMatters: 'It matters.', summary: 'Claude’s summary.', figure: null }]]);
    const day = dailyStories(pool, '2026-12-07', notes);
    expect(day).toHaveLength(30);
    expect(day[0]).toMatchObject({ whyItMatters: 'It matters.', summary: 'Claude’s summary.', topic: 'models', alsoCoveredBy: [] });
    expect(day[1].whyItMatters).toBeNull();
  });

  it('leaves out stories and outlets whose link is not a web address', () => {
    const bad = { ...story(1, '2026-12-07T08:00:00Z'), url: 'javascript:alert(1)' };
    const mixed = { ...story(2, '2026-12-07T09:00:00Z'), alsoCoveredBy: [{ source: 'Bad', url: 'data:text/html,x' }, { source: 'Good', url: 'https://g.test/2' }] };
    const day = dailyStories([bad, mixed], '2026-12-07', new Map());
    expect(day.map((s) => s.url)).toEqual(['https://n.test/2']);
    expect(day[0].alsoCoveredBy).toEqual([{ source: 'Good', url: 'https://g.test/2' }]);
  });
});

describe('mergeDay', () => {
  const saved = dailyStories([story(1, '2026-12-07T08:00:00Z'), story(2, '2026-12-07T09:00:00Z')], '2026-12-07', new Map());

  it('keeps saved stories the pool has since dropped, and adds or refreshes the rest', () => {
    const fresh = dailyStories([story(2, '2026-12-07T09:00:00Z', 3), story(3, '2026-12-07T10:00:00Z')], '2026-12-07', new Map());
    const merged = mergeDay(saved, fresh);
    expect(merged.map((s) => s.url)).toEqual(['https://n.test/2', 'https://n.test/3', 'https://n.test/1']);
    expect(merged[0].alsoCoveredBy).toHaveLength(3);
  });

  it('keeps a saved Claude line when the fresh copy has none yet', () => {
    const withLine = saved.map((s) => ({ ...s, whyItMatters: 'Saved line.' }));
    expect(mergeDay(withLine, saved)[0].whyItMatters).toBe('Saved line.');
  });
});

describe('briefDay', () => {
  it('accepts only real dates written YYYY-MM-DD', () => {
    expect(briefDay('2026-12-07')).toBe('2026-12-07');
    for (const bad of ['2026-13-01', '2026-02-30', '7-12-2026', '2026-12-07x', '']) expect(briefDay(bad)).toBeNull();
  });
});

describe('what an edition keeps for each story', () => {
  const note = {
    whyItMatters: 'Plain line.',
    builderWhy: 'Builder line.',
    summary: null,
    figure: { value: '$2B', label: 'raised in the round' },
  };
  const pooled = {
    ...story(1, '2026-12-07T08:00:00Z'),
    section: 'money',
    image: 'https://img.test/1.jpg',
    opinion: true,
    otherSide: 'Critics say it is overpriced.',
  };

  it('keeps the builder line, section, picture, number and the other side, so the edition can be laid out like the brief', () => {
    const [s] = dailyStories([pooled], '2026-12-07', new Map([[pooled.url, note]]));
    expect(s).toMatchObject({
      whyItMatters: 'Plain line.',
      builderWhy: 'Builder line.',
      section: 'money',
      image: 'https://img.test/1.jpg',
      otherSide: 'Critics say it is overpriced.',
      figure: { value: '$2B', label: 'raised in the round' },
    });
  });

  it('drops the other side when the story is not an opinion piece', () => {
    const [s] = dailyStories([{ ...pooled, opinion: false }], '2026-12-07', new Map());
    expect(s.otherSide).toBeNull();
  });

  it('keeps only web pictures, since they go straight onto a public page', () => {
    const [s] = dailyStories([{ ...pooled, image: 'javascript:alert(1)' }], '2026-12-07', new Map());
    expect(s.image).toBeNull();
  });

  it('keeps a saved builder line and number until fresh ones are written', () => {
    const [saved] = dailyStories([pooled], '2026-12-07', new Map([[pooled.url, note]]));
    const [fresh] = dailyStories([pooled], '2026-12-07', new Map());
    const [merged] = mergeDay([saved], [fresh]);
    expect(merged).toMatchObject({ builderWhy: 'Builder line.', figure: { value: '$2B', label: 'raised in the round' } });
  });
});
