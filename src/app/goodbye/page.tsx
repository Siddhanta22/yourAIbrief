import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperNotice, NoticeTitle, NoticeText } from '@/components/paper/Paper';

export const metadata: Metadata = { title: 'Account deleted · YourAIbrief', robots: { index: false } };

// Where a reader lands after deleting their account.
export default function Goodbye() {
  return (
    <PaperNotice>
      <NoticeTitle>Your account is gone.</NoticeTitle>
      <NoticeText>We’ve erased your settings and the record of your briefs. No more emails from us.</NoticeText>
      <NoticeText className="text-base text-muted">Thanks for reading. If you ever miss it, a new brief is one sign-up away.</NoticeText>
      <Link href="/" className="btn-line mt-8">
        Back to the homepage
      </Link>
    </PaperNotice>
  );
}
