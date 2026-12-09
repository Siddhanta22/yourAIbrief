import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperNotice, NoticeTitle, NoticeText } from '@/components/paper/Paper';

export const metadata: Metadata = { title: 'Page not found · YourAIbrief', robots: { index: false } };

export default function NotFound() {
  return (
    <PaperNotice>
      <p className="text-sm font-semibold text-accent mb-2">Page not found</p>
      <NoticeTitle>This page doesn’t exist.</NoticeTitle>
      <NoticeText>The link may be old or mistyped.</NoticeText>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/brief" className="btn-red">Read today’s brief</Link>
        <Link href="/" className="btn-line">Go to the homepage</Link>
      </div>
      <p className="mt-6 text-[15px] text-muted">
        Looking for your account? <Link href="/auth/signin" className="link-ink">Sign in</Link>
      </p>
    </PaperNotice>
  );
}
