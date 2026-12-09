import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found · YourAIbrief', robots: { index: false } };

export default function NotFound() {
  return (
    <main className="min-h-[70vh] flex items-center justify-center px-4 py-20 dark:bg-neutral-900">
      <div className="max-w-lg text-center">
        <p className="text-sm font-semibold text-primary-600 dark:text-primary-400 mb-3">404</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 dark:text-neutral-100 mb-4">
          This page doesn’t exist.
        </h1>
        <p className="text-lg text-neutral-600 dark:text-neutral-400 mb-8">The link may be old or mistyped.</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/brief" className="btn-primary">
            Read today’s brief
          </Link>
          <Link href="/" className="btn-secondary">
            Go to the homepage
          </Link>
          <Link href="/auth/signin" className="btn-secondary">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
