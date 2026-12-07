import { Suspense } from 'react';
import type { Metadata } from 'next';
import PreferencesContent from './preferences-content';

export const metadata: Metadata = { title: 'Your brief settings · YourAIbrief', robots: { index: false } };

export default function PreferencesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <PreferencesContent />
    </Suspense>
  );
}
