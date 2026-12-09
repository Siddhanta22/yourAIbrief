'use client';

import { Suspense } from 'react';
import UnsubscribePage from './unsubscribe-content';

export default function UnsubscribePageWrapper() {
  return (
    <Suspense fallback={<main className="bg-paper min-h-[70vh]" />}>
      <UnsubscribePage />
    </Suspense>
  );
}

