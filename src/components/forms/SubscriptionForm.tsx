'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { Mail, Check } from 'lucide-react';
import { STORY_TOPICS } from '@/lib/taxonomy';
import { LEVEL_OPTIONS, type Level } from '@/lib/readerPrefs';
import { MAX_SIGNUP_TOPICS, SEND_HOURS } from '@/lib/subscribeInput';
import { describeSchedule } from '@/lib/readerSummary';
import { CodeEntry } from '@/components/auth/CodeEntry';

const STEPS = 4;

function StepIndicator({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-4">
      {Array.from({ length: STEPS }, (_, i) => i + 1).map((s) => (
        <div
          key={s}
          className={`h-1.5 rounded-full transition-all duration-300 ${
            s === step
              ? 'w-6 bg-primary-600'
              : s < step
              ? 'w-1.5 bg-primary-400'
              : 'w-1.5 bg-neutral-200 dark:bg-neutral-700'
          }`}
        />
      ))}
      <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">Step {step} of {STEPS}</span>
    </div>
  );
}

export interface Signup {
  name: string;
  email: string;
  level: Level;
  topics: string[];
  frequency: string;
  dayOfWeek: string;
  dayOfMonth: string;
  timeOfDay: string;
}

interface SubscriptionFormProps {
  // Starts the brief and emails a code; resolves to an error message, or null when sent.
  onSubmit: (signup: Signup) => Promise<string | null>;
}

export function SubscriptionForm({ onSubmit }: SubscriptionFormProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [level, setLevel] = useState<Level | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  // 1 email · 2 how close to AI · 3 topics (optional) · 4 when · then the code
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [frequency, setFrequency] = useState('daily');
  const [dayOfWeek, setDayOfWeek] = useState('Monday');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [timeOfDay, setTimeOfDay] = useState('08:00');
  const [codeSent, setCodeSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.includes('@')) setStep(2);
  };

  const signup = (): Signup | null =>
    level && { name, email: email.trim().toLowerCase(), level, topics, frequency, dayOfWeek, dayOfMonth, timeOfDay };

  const toggleTopic = (id: string) =>
    setTopics((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : prev.length < MAX_SIGNUP_TOPICS ? [...prev, id] : prev));

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const details = signup();
    if (!details || inFlight.current) return; // one signup per click, however fast
    inFlight.current = true;
    setSubmitting(true);
    setError('');
    const problem = await onSubmit(details);
    inFlight.current = false;
    setSubmitting(false);
    if (problem) setError(problem);
    else setCodeSent(true);
  };

  const resend = async () => {
    const details = signup();
    return details ? onSubmit(details) : 'Please start again.';
  };

  const schedule = describeSchedule({
    frequency,
    preferredSendTime: timeOfDay,
    dayOfWeek,
    dayOfMonth: Number(dayOfMonth),
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
  });

  return (
    <div className="w-full max-w-md">
      <AnimatePresence mode="wait" initial={false}>
      {codeSent ? (
        <motion.div
          key="code"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
        >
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
        </motion.div>
      ) : step === 1 ? (
        <motion.form
          key="step-email"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          onSubmit={handleEmailSubmit}
          className="space-y-4"
        >
          <StepIndicator step={1} />
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-neutral-400 w-5 h-5" />
            <input
              type="email"
              aria-label="Email address"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              className="input-field pl-10"
              maxLength={254}
              required
            />
          </div>
          <button
            type="submit"
            disabled={!email || !email.includes('@')}
            className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Get Started
          </button>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center">
            Already a reader?{' '}
            <Link href="/auth/signin" className="text-primary-600 dark:text-primary-400 font-medium hover:underline">
              Sign in →
            </Link>
          </p>
        </motion.form>
      ) : step === 2 ? (
        <motion.div
          key="step-level"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          <StepIndicator step={2} />
          <div className="text-center">
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">How close are you to AI?</h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">Your brief is written for you. You can switch any time.</p>
          </div>
          <div className="space-y-2" role="radiogroup" aria-label="How close are you to AI?">
            {LEVEL_OPTIONS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={level === l.id}
                onClick={() => setLevel(l.id)}
                className={`w-full p-3 rounded-lg border text-left transition-all duration-200 ${
                  level === l.id
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-600'
                }`}
              >
                <span className="block text-sm font-semibold">{l.label}</span>
                <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{l.detail}</span>
              </button>
            ))}
          </div>
          <div>
            <label className="block mb-1 font-medium text-neutral-900 dark:text-neutral-100">
              Your name <span className="font-normal text-neutral-500">(optional)</span>
            </label>
            <input type="text" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" maxLength={100} className="input-field" />
          </div>
          <button type="button" disabled={!level} onClick={() => setStep(3)} className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed">
            Next
          </button>
          <button type="button" onClick={() => setStep(1)} className="btn-ghost w-full text-sm">
            Back to email
          </button>
        </motion.div>
      ) : step === 3 ? (
        <motion.div
          key="step-topics"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          <StepIndicator step={3} />
          <div className="text-center">
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">Anything you’re especially into?</h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Pick up to {MAX_SIGNUP_TOPICS} and you’ll get more of them. Every brief still covers all of AI.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 justify-center">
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
                  className={`px-3 py-1.5 rounded-full border text-sm transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed ${
                    on
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-600'
                  }`}
                >
                  {t.emoji} {t.label}
                  {on && <Check className="inline w-3.5 h-3.5 ml-1 text-primary-600" />}
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => setStep(4)} className="btn-primary w-full">
            {topics.length > 0 ? 'Next' : 'Skip, surprise me'}
          </button>
          <button type="button" onClick={() => setStep(2)} className="btn-ghost w-full text-sm">
            Back
          </button>
        </motion.div>
      ) : (
        <motion.div
          key="step-preferences"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          <StepIndicator step={4} />
          <div className="text-center">
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">When should it arrive?</h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">{schedule}. Change it any time.</p>
          </div>
          <form onSubmit={handleFinalSubmit} className="space-y-4">
            <div>
              <label className="block mb-1 font-medium">Frequency</label>
              <select
                className="input-field"
                value={frequency}
                onChange={e => setFrequency(e.target.value)}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            {frequency === 'weekly' && (
              <div>
                <label className="block mb-1 font-medium">Day of the Week</label>
                <select
                  className="input-field"
                  value={dayOfWeek}
                  onChange={e => setDayOfWeek(e.target.value)}
                >
                  {['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(day => (
                    <option key={day} value={day}>{day}</option>
                  ))}
                </select>
              </div>
            )}
            {frequency === 'monthly' && (
              <div>
                <label className="block mb-1 font-medium">Day of the Month</label>
                <select
                  className="input-field"
                  value={dayOfMonth}
                  onChange={e => setDayOfMonth(e.target.value)}
                >
                  {Array.from({length: 28}, (_, i) => (i+1).toString()).map(day => (
                    <option key={day} value={day}>{day}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-neutral-900 dark:text-neutral-100 mb-2">Delivery time (your time)</label>
              <select className="input-field" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)}>
                {SEND_HOURS.map((h) => (
                  <option key={h.value} value={h.value}>{h.label}</option>
                ))}
              </select>
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400 text-center">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={submitting}
            >
              {submitting ? (
                <span className="flex items-center justify-center">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                  Sending your code…
                </span>
              ) : (
                'Start my brief'
              )}
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="btn-ghost w-full text-sm"
            >
              Back
            </button>
          </form>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
} 