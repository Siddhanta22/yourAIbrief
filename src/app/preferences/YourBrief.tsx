'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { LEVEL_OPTIONS, LEVEL_NAMES, MIN_SECTIONS_ON, SWITCHABLE_SECTIONS, shownSections, type SwitchableSection } from '@/core/readerPrefs';
import { LIGHTNING, STORY_SECTIONS, STORY_TOPICS, TRY_THIS } from '@/core/taxonomy';
import type { TopicSetting } from '@/core/feedback';
import { SEND_HOURS } from '@/core/subscribeInput';
import { briefDay, briefWhen } from '@/core/briefTime';
import { DeleteAccount, Details } from './Account';
import { post, ui, type Reader } from './ui';

// The Your brief page for a signed-in reader: where their brief stands, every
// setting (each change saves as soon as it's made), their details, past
// briefs, a break, and leaving.

const LENGTHS = [
  { id: 'quick', name: 'Skim', detail: 'About 2 minutes: The Big One, 4 stories, plus 3 in the Lightning Round.' },
  { id: 'standard', name: 'Read', detail: 'About 5 minutes: The Big One, 9 stories, plus 5 in the Lightning Round.' },
  { id: 'deep', name: 'Dive', detail: 'About 10 minutes: The Big One, 16 stories, plus 8 in the Lightning Round.' },
] as const;

const SECTION_NAMES = {
  ...Object.fromEntries(STORY_SECTIONS.map((s) => [s.id, { name: s.label, detail: s.description }])),
  [LIGHTNING]: { name: 'Lightning Round', detail: 'Everything else worth knowing, one line each.' },
  [TRY_THIS]: { name: 'Try This', detail: 'One thing to try.' },
} as Record<SwitchableSection, { name: string; detail: string }>;

const SETTINGS: { id: TopicSetting; label: string }[] = [
  { id: 'less', label: 'Less' },
  { id: 'normal', label: 'Normal' },
  { id: 'more', label: 'More' },
];

const TOPICS_AT_FIRST = 5;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const YEAR_MS = 365 * 24 * 3600 * 1000;

const cityOf = (zone: string) => (zone === 'UTC' ? 'UTC' : zone.split('/').pop()!.replace(/_/g, ' '));

function zones(current: string): { id: string; label: string }[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] };
  const all = intl.supportedValuesOf?.('timeZone') ?? [];
  const ids = [...new Set(['UTC', current, ...all])];
  return ids
    .map((id) => ({ id, label: id === 'UTC' ? 'UTC' : `${cityOf(id)} (${id.split('/')[0].replace(/_/g, ' ')})` }))
    .sort((a, b) => (a.id === 'UTC' ? -1 : b.id === 'UTC' ? 1 : a.label.localeCompare(b.label)));
}

function scheduleWords(r: Reader): string {
  if (r.frequency === 'weekly') return `every ${r.dayOfWeek}`;
  if (r.frequency === 'monthly') return `once a month`;
  return 'every day';
}

const pastDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

type Status = { at: 'idle' } | { at: 'saving' } | { at: 'saved' } | { at: 'error'; message: string };

export function YourBrief({ initial, onSignedOut }: { initial: Reader; onSignedOut: () => void }) {
  const { update } = useSession();
  const [reader, setReader] = useState(initial);
  const [status, setStatus] = useState<Status>({ at: 'idle' });
  const [allTopics, setAllTopics] = useState(false);
  const [loadingPast, setLoadingPast] = useState(false);
  const latest = useRef(0);
  const [openedAt] = useState(() => Date.now());

  // "Saved" shows for a moment, then goes.
  const saved = () => {
    setStatus({ at: 'saved' });
    setTimeout(() => setStatus((s) => (s.at === 'saved' ? { at: 'idle' } : s)), 2500);
  };

  // Shows the change at once, then saves it. Saves go one at a time, so two
  // quick clicks can't overwrite each other on the server. The newest answer
  // wins; a refused change reloads what's really saved.
  const queue = useRef(Promise.resolve());
  const save = (body: Record<string, unknown>, shown: Partial<Reader> = {}) => {
    setReader((r) => ({ ...r, ...shown }));
    const mine = ++latest.current;
    setStatus({ at: 'saving' });
    queue.current = queue.current.then(async () => {
      const res = await post<{ reader: Reader }>('/api/preferences', body);
      if (res.signIn) return onSignedOut();
      if (!res.success) {
        setStatus({ at: 'error', message: res.message! });
        return refresh();
      }
      if (mine !== latest.current) return; // a newer change is on its way
      setReader((r) => ({ ...res.reader, past: r.past }));
      saved();
    });
  };

  const refresh = async (past = reader.past.briefs.length) => {
    const res = await fetch(`/api/preferences?past=${past}`).catch(() => null);
    if (res?.status === 401) return onSignedOut();
    const data = await res?.json().catch(() => null);
    if (data?.success) setReader(data.reader);
  };

  const restart = async () => {
    setStatus({ at: 'saving' });
    const res = await post('/api/user/restart', {});
    if (!res.success) return setStatus({ at: 'error', message: res.message! });
    await refresh();
    await update(); // the edition's bar knows too
    saved();
  };

  const shown = new Set<string>(shownSections(reader));
  const zoneList = useMemo(() => zones(reader.timezone), [reader.timezone]);
  const topics = allTopics ? STORY_TOPICS : STORY_TOPICS.slice(0, TOPICS_AT_FIRST);
  const firstName = reader.name?.trim().split(/\s+/)[0];
  const latestBrief = reader.past.briefs[0];
  const settingsOpen = reader.state === 'on' || reader.state === 'paused';

  const headline = (() => {
    if (reader.state === 'none') return 'You haven’t set up your brief yet.';
    if (reader.state === 'off') return 'Your brief is switched off.';
    if (reader.state === 'paused') {
      return new Date(reader.pausedUntil!).getTime() - openedAt > YEAR_MS
        ? 'Your brief is paused because it went unread for a while.'
        : `Your brief is paused until ${briefDay(reader.pausedUntil!, reader.timezone)}.`;
    }
    const lands = reader.nextBriefAt ? `Your next brief lands ${briefWhen(reader.nextBriefAt, reader.timezone)}.` : 'Your brief is on.';
    return firstName ? `Hi ${firstName}. ${lands}` : lands;
  })();

  return (
    <>
      <header>
        <p className={ui.label}>Your brief</p>
        <h1 className="font-display font-bold text-[38px] sm:text-[48px] leading-[1.05] tracking-[-0.02em] mt-2 text-balance [overflow-wrap:break-word]">
          {headline}
        </h1>
        <p className="font-serif text-xl leading-normal text-ink-2 mt-3">
          {reader.state === 'none'
            ? 'Pick what you want to hear about and when, and it starts landing in your inbox.'
            : reader.state === 'off'
              ? 'Start it again and it comes back with the settings you had.'
              : `${LENGTHS.find((l) => l.id === reader.length)!.name} length, ${scheduleWords(reader)}. Change anything below and it saves as you go.`}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px] font-semibold">
          {reader.state === 'none' && (
            <Link href="/#subscribe" className="btn-red">
              Set up my brief
            </Link>
          )}
          {reader.state === 'off' && (
            <button type="button" onClick={restart} disabled={status.at === 'saving'} className="btn-red">
              Start it again
            </button>
          )}
          {reader.state === 'paused' && (
            <button type="button" onClick={() => save({ change: { resume: true } })} disabled={status.at === 'saving'} className="btn-red">
              Resume now
            </button>
          )}
          {latestBrief && (
            <Link href={`/newsletter/${latestBrief.id}`} className="link-ink">
              Open your latest brief
            </Link>
          )}
          {reader.state === 'on' && (
            <a href="#break" className="link-ink">
              Pause it
            </a>
          )}
        </div>
      </header>

      {settingsOpen && (
        <>
          <section className={ui.section} aria-labelledby="level">
            <h2 id="level" className={ui.label}>
              Written for
            </h2>
            <p className={ui.lede}>Which one’s you?</p>
            <div className="mt-4 grid sm:grid-cols-2 gap-3">
              {LEVEL_OPTIONS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={reader.level === l.id}
                  onClick={() => reader.level !== l.id && save({ change: { level: l.id } }, { level: l.id })}
                  className={ui.choice(reader.level === l.id)}
                >
                  <span className="block font-semibold">{LEVEL_NAMES[l.id]}</span>
                  <span className={ui.detail}>{l.detail}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={ui.section} aria-labelledby="length">
            <h2 id="length" className={ui.label}>
              Length
            </h2>
            <div className="mt-4 grid sm:grid-cols-3 gap-3">
              {LENGTHS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={reader.length === l.id}
                  onClick={() => reader.length !== l.id && save({ change: { length: l.id } }, { length: l.id })}
                  className={ui.choice(reader.length === l.id)}
                >
                  <span className="block font-semibold">{l.name}</span>
                  <span className={ui.detail}>{l.detail}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={ui.section} aria-labelledby="topics">
            <h2 id="topics" className={ui.label}>
              Topics
            </h2>
            <p className={ui.lede}>Turn a topic up and its stories come first. You’ll still get the day’s biggest news.</p>
            <div className="mt-2">
              {topics.map((t) => {
                const now = reader.topics[t.id];
                return (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 border-b border-rule">
                    <span>
                      {t.label}
                      {now?.tuned && <span className="block text-sm text-muted">{now.tuned === 'up' ? 'Turned up by what you read' : 'Turned down by your votes'}</span>}
                    </span>
                    <div role="radiogroup" aria-label={t.label} className="flex border border-ink">
                      {SETTINGS.map((o, i) => {
                        const on = now?.setting === o.id;
                        return (
                          <button
                            key={o.id}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() =>
                              !on && save({ topicSettings: { [t.id]: o.id } }, { topics: { ...reader.topics, [t.id]: { setting: o.id, byHand: true, tuned: null } } })
                            }
                            className={`min-h-9 px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                              i > 0 ? 'border-l border-ink' : ''
                            } ${on ? 'bg-ink text-paper' : 'hover:bg-paper-2'}`}
                          >
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <button type="button" onClick={() => setAllTopics((v) => !v)} className={`${ui.link} mt-3`}>
              {allTopics ? 'Show fewer topics' : `Show all ${STORY_TOPICS.length} topics`}
            </button>
          </section>

          <section className={ui.section} aria-labelledby="sections">
            <h2 id="sections" className={ui.label}>
              What’s in it
            </h2>
            <p className={ui.lede}>The Big One is always there. Switch off anything you skip.</p>
            <div className="mt-2 grid sm:grid-cols-2 gap-x-8">
              {SWITCHABLE_SECTIONS.map((id) => {
                const on = shown.has(id);
                const last = on && shown.size <= MIN_SECTIONS_ON;
                const sections = { ...reader.sections, [id]: !on };
                return (
                  <label key={id} className={`flex gap-3 items-start py-2.5 border-b border-rule ${last ? '' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={last}
                      onChange={() => save({ change: { sections } }, { sections })}
                      className="mt-1 w-[18px] h-[18px] rounded-none border-ink text-ink focus:ring-accent"
                    />
                    <span>
                      <span className="block font-semibold">{SECTION_NAMES[id].name}</span>
                      <span className="block text-sm leading-[1.45] text-muted">{last ? `At least ${MIN_SECTIONS_ON} stay on.` : SECTION_NAMES[id].detail}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className={ui.section} aria-labelledby="when">
            <h2 id="when" className={ui.label}>
              When it lands
            </h2>
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <label className={ui.fieldLabel}>
                How often
                <select
                  className="field mt-2 font-normal"
                  value={reader.frequency}
                  onChange={(e) => {
                    const frequency = e.target.value as Reader['frequency'];
                    save({ change: { frequency } }, { frequency });
                  }}
                >
                  <option value="daily">Every day</option>
                  <option value="weekly">Once a week</option>
                  <option value="monthly">Once a month</option>
                </select>
              </label>
              {reader.frequency === 'weekly' && (
                <label className={ui.fieldLabel}>
                  On
                  <select className="field mt-2 font-normal" value={reader.dayOfWeek} onChange={(e) => save({ change: { dayOfWeek: e.target.value } }, { dayOfWeek: e.target.value })}>
                    {WEEKDAYS.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
              )}
              {reader.frequency === 'monthly' && (
                <label className={ui.fieldLabel}>
                  Day of the month
                  <select
                    className="field mt-2 font-normal"
                    value={reader.dayOfMonth}
                    onChange={(e) => save({ change: { dayOfMonth: Number(e.target.value) } }, { dayOfMonth: Number(e.target.value) })}
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className={ui.fieldLabel}>
                Time
                <select
                  className="field mt-2 font-normal"
                  value={reader.preferredSendTime}
                  onChange={(e) => save({ preferredSendTime: e.target.value }, { preferredSendTime: e.target.value })}
                >
                  {SEND_HOURS.map((h) => (
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.fieldLabel}>
                Time zone
                <select className="field mt-2 font-normal" value={reader.timezone} onChange={(e) => save({ timezone: e.target.value }, { timezone: e.target.value })}>
                  {zoneList.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        </>
      )}

      <Details reader={reader} saveName={(name) => save({ name }, { name })} onEmailChanged={() => refresh()} />

      <section className={ui.section} aria-labelledby="past">
        <h2 id="past" className={ui.label}>
          Your past briefs
        </h2>
        {reader.past.briefs.length === 0 ? (
          <p className={ui.lede}>Your first brief hasn’t gone out yet. It’ll be here once it has.</p>
        ) : (
          <>
            <p className={ui.lede}>Every brief we’ve sent you, newest first.</p>
            <ul className="mt-2">
              {reader.past.briefs.map((b) => (
                <li key={b.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-3 border-b border-rule items-baseline">
                  <span className="text-[15px] text-muted">{pastDay(b.sentAt)}</span>
                  <Link href={`/newsletter/${b.id}`} className="font-display font-bold text-xl leading-tight hover:text-accent [overflow-wrap:break-word]">
                    {b.lead}
                  </Link>
                </li>
              ))}
            </ul>
            {reader.past.more && (
              <button
                type="button"
                disabled={loadingPast}
                onClick={async () => {
                  setLoadingPast(true);
                  await refresh(reader.past.briefs.length + 10);
                  setLoadingPast(false);
                }}
                className={`${ui.link} mt-3`}
              >
                {loadingPast ? 'Loading…' : 'Show more'}
              </button>
            )}
          </>
        )}
      </section>

      {settingsOpen && (
        <section id="break" className="mt-10 bg-paper-2 p-6 scroll-mt-24" aria-labelledby="break-title">
          <h2 id="break-title" className="font-display font-bold text-[26px] leading-tight">
            Need a break?
          </h2>
          <p className="font-serif text-lg leading-normal text-ink-2 mt-1">Pause it and it starts again on its own. No hard feelings either way.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {reader.state === 'paused' ? (
              <button type="button" onClick={() => save({ change: { resume: true } })} className="btn-line">
                Resume now
              </button>
            ) : (
              <>
                <button type="button" onClick={() => save({ change: { pauseDays: 14 } })} className="btn-line">
                  Pause 2 weeks
                </button>
                <button type="button" onClick={() => save({ change: { pauseDays: 30 } })} className="btn-line">
                  Pause a month
                </button>
              </>
            )}
            <a href={reader.unsubscribeUrl} className="link-ink text-[15px] text-muted ml-2">
              Unsubscribe
            </a>
          </div>
        </section>
      )}

      <DeleteAccount email={reader.email} />

      <div aria-live="polite" className="fixed bottom-4 right-4 z-40 pointer-events-none">
        {status.at !== 'idle' && (
          <p
            className={`pointer-events-auto bg-paper border px-4 py-2 text-[15px] shadow-[3px_3px_0_var(--rule)] ${
              status.at === 'error' ? 'border-accent text-accent max-w-xs' : 'border-ink text-ink'
            }`}
          >
            {status.at === 'saving' ? 'Saving…' : status.at === 'saved' ? 'Saved' : status.message}
          </p>
        )}
      </div>
    </>
  );
}
