import { Suspense } from 'react';
import type { Metadata } from 'next';
import FeedbackContent from './feedback-content';

export const metadata: Metadata = { title: 'Thanks for the feedback · YourAIbrief', robots: { index: false } };

export default function FeedbackPage() {
  return (
    <Suspense fallback={<main className="bg-paper min-h-[70vh]" />}>
      <FeedbackContent />
    </Suspense>
  );
}
