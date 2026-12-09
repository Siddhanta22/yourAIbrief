import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import SignInClient from './SignInClient';

export const metadata: Metadata = { title: 'Sign in · YourAIbrief' };

// Google shows only once its keys are set in this deployment.
export default function SignInPage() {
  const googleEnabled = !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
  return (
    <Suspense
      fallback={<main className="bg-paper min-h-[70vh]" />}
    >
      <SignInClient googleEnabled={googleEnabled} />
    </Suspense>
  );
}