import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = { title: 'About · YourAIbrief' };

export default function AboutPage() {
  return (
    <PaperPage
      title="We read the AI news, so you can read what matters."
      standfirst="Claude reads the day’s AI news from trusted outlets so you don’t have to, and every story links to the original reporting. Written for builders and for anyone keeping up with AI."
    >
      <div className="prose-paper">
        <h2>How we pick the stories</h2>
        <p>
          When several outlets report the same thing, we merge them into one story and rank it higher: the more outlets
          covering it, the more it probably matters. Every story links to the original reporting, so you can always read
          the source.
        </p>
        <h2>Written for you</h2>
        <p>
          Pick <strong className="text-ink">I build with it</strong> to hear what each story means for the things you
          make, or <strong className="text-ink">I’m just keeping up</strong> for what it means for everyone else. Choose
          your topics, how long your brief is and the hour it arrives, and change them whenever you like.
        </p>
        <h2>Free, and easy to leave</h2>
        <p>YourAIbrief is free. Every brief has a one-click unsubscribe link at the bottom.</p>
      </div>

      <div className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link href="/#subscribe" className="btn-red">
          Start my brief
        </Link>
        <Link href="/brief" className="link-ink text-[15px] font-semibold">
          Read today’s brief first
        </Link>
      </div>
    </PaperPage>
  );
}
