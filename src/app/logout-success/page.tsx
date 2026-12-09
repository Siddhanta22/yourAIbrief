'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PaperNotice, NoticeTitle, NoticeText } from '@/components/paper/Paper';

export default function LogoutSuccessPage() {
  const router = useRouter();

  // Back to the homepage after a few seconds.
  useEffect(() => {
    const timer = setTimeout(() => router.push('/'), 3000);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <PaperNotice>
      <NoticeTitle>You’re signed out.</NoticeTitle>
      <NoticeText>Your brief keeps arriving as usual. Taking you to the homepage in a moment.</NoticeText>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className="btn-line">Go to the homepage</Link>
        <Link href="/auth/signin" className="btn-line">Sign in again</Link>
      </div>
    </PaperNotice>
  );
}
