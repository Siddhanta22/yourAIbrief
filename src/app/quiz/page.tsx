import { Suspense } from 'react';
import type { Metadata } from 'next';
import QuizContent from './quiz-content';

export const metadata: Metadata = { title: 'Quiz time · YourAIbrief', robots: { index: false } };

export default function QuizPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <QuizContent />
    </Suspense>
  );
}
