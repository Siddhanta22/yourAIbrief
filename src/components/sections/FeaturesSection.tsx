'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Brain, Zap, Target, Shield, Clock, GraduationCap } from 'lucide-react';

const features = [
  {
    icon: Brain,
    title: 'AI-Powered Curation',
    description: 'Claude reads every story from 30+ trusted outlets, labs and newsletters, scores its quality and says why it matters.',
  },
  {
    icon: Zap,
    title: 'Real-time Updates',
    description: 'Get breaking AI news and research papers within hours of publication.',
  },
  {
    icon: Target,
    title: 'Personalized Content',
    description: 'Written for your level, and it learns the topics you like from your 👍 and 👎.',
  },
  {
    icon: Shield,
    title: 'Straight to the Source',
    description: 'Every story links to the original reporting, with the other outlets that covered it. Low-quality stories are left out.',
  },
  {
    icon: Clock,
    title: 'Flexible Delivery',
    description: 'Choose your preferred delivery time and frequency.',
  },
  {
    icon: GraduationCap,
    title: 'Learn as You Go',
    description: 'An AI term explained, a quick quiz on the week’s news, and something new to try in every brief.',
  },
];

export function FeaturesSection() {
  return (
    <section className="py-20 bg-white dark:bg-neutral-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={false}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          viewport={{ once: true }}
          className="text-center mb-12 sm:mb-16 px-4 animate-fade-in"
        >
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 dark:text-neutral-100 mb-3 sm:mb-4">
            Why Choose YourAIbrief?
          </h2>
          <p className="text-base sm:text-lg md:text-xl text-neutral-600 dark:text-neutral-400 max-w-3xl mx-auto">
            Claude reads the day’s AI news from trusted outlets so you don’t have to, and every story links to the original reporting.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <motion.div
              key={feature.title}
              initial={false}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: index * 0.1 }}
              viewport={{ once: true }}
              className="card p-6 hover:shadow-lg transition-shadow duration-300"
            >
              <div className="flex items-center mb-4">
                <div className="p-3 bg-primary-100 dark:bg-primary-900/30 rounded-lg">
                  <feature.icon className="w-6 h-6 text-primary-600" />
                </div>
              </div>
              <h3 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
                {feature.title}
              </h3>
              <p className="text-neutral-600 dark:text-neutral-400">
                {feature.description}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
} 