'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, Check } from 'lucide-react';
import { STORY_TOPICS } from '@/lib/taxonomy';
import { LEVEL_OPTIONS, type Level } from '@/lib/readerPrefs';
import { MAX_SIGNUP_TOPICS, SEND_HOURS } from '@/lib/subscribeInput';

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

interface SubscriptionFormProps {
  onSubmit: (
    name: string,
    email: string,
    choices: { level: Level; topics: string[] },
    deliveryPreferences?: { frequency: string; dayOfWeek?: string; dayOfMonth?: string; timeOfDay: string }
  ) => void;
  isSubmitting?: boolean;
}

export function SubscriptionForm({ onSubmit, isSubmitting = false }: SubscriptionFormProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [level, setLevel] = useState<Level | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  // 1 email · 2 how close to AI · 3 topics (optional) · 4 when
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [frequency, setFrequency] = useState('daily');
  const [dayOfWeek, setDayOfWeek] = useState('Monday');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [timeOfDay, setTimeOfDay] = useState('08:00');
  const [showCheckEmail, setShowCheckEmail] = useState(false);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) return;
    
    try {
      console.log('Checking if email exists:', email);
      const checkResponse = await fetch(`/api/user/exists?email=${encodeURIComponent(email)}`);

      if (!checkResponse.ok) {
        console.error('Check email failed:', checkResponse.status);
        // On error, assume new user and continue
        setStep(2);
        return;
      }

      const checkData = await checkResponse.json();
      console.log('Email check response:', checkData);

      if (checkData.exists && checkData.isActive) {
        // User exists - send a one-time sign-in link instead of creating a
        // session directly (typing an email alone is not proof of ownership)
        console.log('User exists, sending sign-in link');

        try {
          await fetch('/api/auth/request-signin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
        } catch (requestError) {
          console.error('Request sign-in error:', requestError);
        }
        setShowCheckEmail(true);
        return;
      }
      
      // New user - on to the level question
      setStep(2);
    } catch (error) {
      console.error('Error checking email:', error);
      // On error, assume new user and continue
      setStep(2);
    }
  };

  const toggleTopic = (id: string) =>
    setTopics((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : prev.length < MAX_SIGNUP_TOPICS ? [...prev, id] : prev));

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!level) return;
    onSubmit(name, email, { level, topics }, { frequency, dayOfWeek, dayOfMonth, timeOfDay });
  };

  return (
    <div className="w-full max-w-md">
      <AnimatePresence mode="wait" initial={false}>
      {showCheckEmail ? (
        <motion.div
          key="check-email"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="text-center space-y-3"
        >
          <Mail className="w-10 h-10 text-primary-600 mx-auto" />
          <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            Check your email
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            We've sent a sign-in link to <strong>{email}</strong>. Click it to continue - it expires in 15 minutes.
          </p>
          <button
            type="button"
            onClick={() => setShowCheckEmail(false)}
            className="btn-ghost w-full text-sm"
          >
            Back to email
          </button>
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              className="input-field pl-10"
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
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" className="input-field" />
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
            <p className="text-sm text-neutral-600 dark:text-neutral-400">Every day at 8:00 your time suits most people. Change it any time.</p>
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
            <button
              type="submit"
              className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                  Subscribing...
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