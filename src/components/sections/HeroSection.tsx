'use client';

import { motion } from 'motion/react';
import { Sparkles } from 'lucide-react';
import { SubscriptionForm, type Signup } from '@/components/forms/SubscriptionForm';

// Saves the answers and emails a code. Resolves to a message to show, or null.
async function startBrief(s: Signup): Promise<string | null> {
  try {
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: s.name,
        email: s.email,
        level: s.level,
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

export function HeroSection() {
  return (
    <section id="subscribe" className="relative min-h-[60vh] flex items-center justify-center overflow-hidden">
      {/* Background gradient */}
      <div className="absolute inset-0 gradient-bg" />
      
      {/* Animated background elements */}
      <div className="absolute inset-0 overflow-hidden">
        <motion.div
          className="absolute top-20 left-10 w-72 h-72 bg-primary-200 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-float"
          animate={{
            scale: [1, 1.2, 1],
            rotate: [0, 180, 360],
          }}
          transition={{
            duration: 20,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        />
        <motion.div
          className="absolute top-40 right-10 w-72 h-72 bg-secondary-200 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-float"
          animate={{
            scale: [1.2, 1, 1.2],
            rotate: [360, 180, 0],
          }}
          transition={{
            duration: 25,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <motion.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="space-y-4 animate-fade-in"
        >
          {/* Badge */}
          <motion.div
            initial={false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2, duration: 0.5 }}
            className="inline-flex items-center px-4 py-2 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 text-sm font-medium"
          >
            <Sparkles className="w-4 h-4 mr-2" />
            AI-Powered Content Curation
          </motion.div>

          {/* Main headline */}
          <motion.h1
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.8 }}
            className="text-4xl sm:text-5xl lg:text-6xl font-bold text-neutral-900 dark:text-neutral-100"
          >
            Your Daily{' '}
            <span className="text-gradient">AI Intelligence</span>
            <br />
            Delivered
          </motion.h1>

          {/* Subtitle */}
          <motion.p
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="text-xl sm:text-2xl text-neutral-600 dark:text-neutral-400 max-w-3xl mx-auto leading-relaxed"
          >
            Stay ahead with curated AI news, breakthroughs, and insights. 
            Personalized for researchers, developers, and AI enthusiasts.
          </motion.p>

          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6, duration: 0.8 }}
            className="max-w-md mx-auto"
          >
            <SubscriptionForm onSubmit={startBrief} />
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
} 