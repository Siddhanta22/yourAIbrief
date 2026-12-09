'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { STORY_TOPICS } from '@/core/taxonomy';
import { LEVEL_OPTIONS, type Length, type Level } from '@/core/readerPrefs';
import { MAX_SIGNUP_TOPICS, SEND_HOURS } from '@/core/subscribeInput';
import { describeSchedule } from '@/core/readerSummary';
import { CodeEntry } from '@/components/auth/CodeEntry';

const STEPS = 4;

export interface Signup {
  name: string;
  email: string;
  level: Level;
  length?: Length;
  topics: string[];
  frequency: string;
  dayOfWeek: string;
  dayOfMonth: string;
  timeOfDay: string;
}

// Saves the answers and emails a code. Resolves to a message to show, or null.
export async function startBrief(s: Signup): Promise<string | null> {
  try {
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: s.name,
        email: s.email,
        level: s.level,
        length: s.length,
        topics: s.topics,
        preferredSendTime: s.timeOfDay,
        frequency: s.frequency,
        dayOfWeek: s.dayOfWeek,
        dayOfMonth: s.dayOfMonth,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return data.message || 'Something went wrong on our side. Please try again in a minute.';
  } catch {
    return 'We couldn’t reach the server. Check your connection and try again.';
  }
}

function StepLine({ step, title, hint }: { step: number; title: string; hint?: string }) {
  return (
    <div>
      <p className="text-sm text-muted">
        Step {step} of {STEPS}
      </p>
      <h3 className="font-display font-bold text-2xl leading-snug mt-1">{title}</h3>
      {hint && <p className="font-serif text-lg text-ink-2 mt-1">{hint}</p>}
    </div>
  );
}

const choice = (on: boolean) =>
  `w-full text-left px-4 py-3 min-h-11 border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    on ? 'border-ink border-2 bg-paper-2' : 'border-ink/40 hover:border-ink hover:bg-paper-2'
  }`;
const label = 'block text-[15px] font-semibold text-ink mb-1.5';
const back = 'text-[15px] text-muted link-ink';

interface SubscriptionFormProps {
  // Filled in from the edition: the email typed in a slip, and the level and length being read.
  email?: string;
  level?: Level;
  length?: Length;
}

// The four steps: email, how close to AI, topics (optional), when. Then the code.
export function SubscriptionForm({ email: startEmail = '', level: startLevel, length }: SubscriptionFormProps) {
  // The edition can hold two forms at once: each needs its own field ids.
  const uid = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState(startEmail);
  const [level, setLevel] = useState<Level | null>(startLevel ?? null);
  const [topics, setTopics] = useState<string[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(startEmail.includes('@') ? 2 : 1);
  const [frequency, setFrequency] = useState('daily');
  const [dayOfWeek, setDayOfWeek] = useState('Monday');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [timeOfDay, setTimeOfDay] = useState('08:00');
  const [codeSent, setCodeSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const signup = (): Signup | null =>
    level && { name, email: email.trim().toLowerCase(), level, length, topics, frequency, dayOfWeek, dayOfMonth, timeOfDay };

  const toggleTopic = (id: string) =>
    setTopics((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : prev.length < MAX_SIGNUP_TOPICS ? [...prev, id] : prev));

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    const details = signup();
    if (!details || inFlight.current) return; // one signup per click, however fast
    inFlight.current = true;
    setSubmitting(true);
    setError('');
    const problem = await startBrief(details);
    inFlight.current = false;
    setSubmitting(false);
    if (problem) setError(problem);
    else setCodeSent(true);
  };

  const resend = async () => {
    const details = signup();
    return details ? startBrief(details) : 'Please start again.';
  };

  const schedule = describeSchedule({
    frequency,
    preferredSendTime: timeOfDay,
    dayOfWeek,
    dayOfMonth: Number(dayOfMonth),
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
  });

  if (codeSent) {
    return (
      <CodeEntry
        email={email.trim().toLowerCase()}
        heading="One last step: your code"
        next="/dashboard"
        onResend={resend}
        onChangeEmail={() => {
          setCodeSent(false);
          setStep(1);
        }}
      />
    );
  }

  if (step === 1) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (email.includes('@')) setStep(2);
        }}
        className="space-y-4"
      >
        <StepLine step={1} title="Where should we send it?" />
        <div>
          <label htmlFor={`${uid}-email`} className="sr-only">
            Email address
          </label>
          <input id={`${uid}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="field" maxLength={254} required />
        </div>
        <button type="submit" disabled={!email.includes('@')} className="btn-red w-full">
          Next
        </button>
        <p className="text-[15px] text-muted">
          Already a reader? <Link href="/auth/signin" className="link-ink font-semibold">Sign in</Link>
        </p>
      </form>
    );
  }

  if (step === 2) {
    return (
      <div className="space-y-4">
        <StepLine step={2} title="How close are you to AI?" hint="Your brief is written for you. You can switch any time." />
        <div className="space-y-2" role="radiogroup" aria-label="How close are you to AI?">
          {LEVEL_OPTIONS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)} className={choice(level === l.id)}>
              <span className="block font-semibold">{l.label}</span>
              <span className="block text-sm text-muted mt-0.5">{l.detail}</span>
            </button>
          ))}
        </div>
        <div>
          <label htmlFor={`${uid}-name`} className={label}>
            Your name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id={`${uid}-name`} type="text" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="field" />
        </div>
        <button type="button" disabled={!level} onClick={() => setStep(3)} className="btn-red w-full">
          Next
        </button>
        <button type="button" onClick={() => setStep(1)} className={back}>
          Back to email
        </button>
      </div>
    );
  }

  if (step === 3) {
    return (
      <div className="space-y-4">
        <StepLine step={3} title="Anything you’re especially into?" hint={`Pick up to ${MAX_SIGNUP_TOPICS} and you’ll get more of them. Every brief still covers all of AI.`} />
        <div className="flex flex-wrap gap-2">
          {STORY_TOPICS.map((t) => {
            const on = topics.includes(t.id);
            const full = !on && topics.length >= MAX_SIGNUP_TOPICS;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                disabled={full}
                title={t.description}
                onClick={() => toggleTopic(t.id)}
                className={`px-3 min-h-10 border text-[15px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 disabled:cursor-not-allowed ${
                  on ? 'border-ink bg-ink text-paper' : 'border-ink/40 hover:border-ink'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => setStep(4)} className="btn-red w-full">
          {topics.length > 0 ? 'Next' : 'Skip, surprise me'}
        </button>
        <button type="button" onClick={() => setStep(2)} className={back}>
          Back
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={finish} className="space-y-4">
      <StepLine step={4} title="When should it arrive?" hint={`${schedule}. Change it any time.`} />
      <div>
        <label htmlFor={`${uid}-frequency`} className={label}>How often</label>
        <select id={`${uid}-frequency`} className="field" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      {frequency === 'weekly' && (
        <div>
          <label htmlFor={`${uid}-weekday`} className={label}>Day of the week</label>
          <select id={`${uid}-weekday`} className="field" value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value)}>
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => (
              <option key={day} value={day}>{day}</option>
            ))}
          </select>
        </div>
      )}
      {frequency === 'monthly' && (
        <div>
          <label htmlFor={`${uid}-monthday`} className={label}>Day of the month</label>
          <select id={`${uid}-monthday`} className="field" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)}>
            {Array.from({ length: 28 }, (_, i) => String(i + 1)).map((day) => (
              <option key={day} value={day}>{day}</option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor={`${uid}-time`} className={label}>Time (your time)</label>
        <select id={`${uid}-time`} className="field" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)}>
          {SEND_HOURS.map((h) => (
            <option key={h.value} value={h.value}>{h.label}</option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-[15px] text-accent">
          {error}
        </p>
      )}
      <button type="submit" className="btn-red w-full" disabled={submitting}>
        {submitting ? 'Sending your code…' : 'Start my brief'}
      </button>
      <button type="button" onClick={() => setStep(3)} className={back}>
        Back
      </button>
    </form>
  );
}
