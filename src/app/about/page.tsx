import type { Metadata } from 'next';
import Link from 'next/link';
import { PaperPage } from '@/components/paper/Paper';

export const metadata: Metadata = { title: 'About · YourAIbrief' };

export default function AboutPage() {
  return (
    <PaperPage
      title="We read the AI news, so you can read what matters."
      standfirst="Every day we go through the AI news from trusted outlets and keep what’s worth knowing. Every story links to the original reporting."
    >
      <div className="prose-paper">
        <h2>How we pick the stories</h2>
        <p>
          When lots of outlets cover the same thing, it’s probably big. We fold their reports into one story, put it
          higher up, and link to all of them.
        </p>
        <h2>Written for you</h2>
        <p>
          Pick <strong className="text-ink">I build with it</strong> for more on new models, tools, research and
          startups, and what each means for what you’re building. Pick{' '}
          <strong className="text-ink">I’m just keeping up</strong> for the AI news everyone’s talking about, and what it
          means for you. Choose your topics, how long it runs and when it lands, and change any of it whenever you like.
        </p>
        <h2>Free, and easy to leave</h2>
        <p>YourAIbrief is free. Every brief ends with a one-click unsubscribe. No hard feelings.</p>
      </div>

      <div className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link href="/#subscribe" className="btn-red">
          Start my brief
        </Link>
        <Link href="/" className="link-ink text-[15px] font-semibold">
          Read today’s edition
        </Link>
      </div>
    </PaperPage>
  );
}
