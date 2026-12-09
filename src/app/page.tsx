import { readHomeEdition } from '@/core/dailyBriefStore';
import { readyExtras } from '@/core/storyNoteStore';
import { Edition } from '@/components/edition/Edition';
import { SignupSlip } from '@/components/edition/Signup';

// The homepage is the edition: the newest day with enough stories, the same
// for everyone. Rebuilt at most every 5 minutes, so visitors share one read.
export const revalidate = 300;

const utcToday = () => new Date().toISOString().slice(0, 10);

export default async function Home() {
  const [edition, extras] = await Promise.all([
    // A failed read throws, so the cache keeps serving the last good page; only
    // a build without the database falls back to the empty page.
    readHomeEdition().catch((error) => {
      if (process.env.NEXT_PHASE !== 'phase-production-build') throw error;
      console.error('[Home] could not read the edition:', error);
      return null;
    }),
    readyExtras(new Date()).catch(() => null),
  ]);

  if (!edition) {
    return (
      <main className="bg-paper text-ink min-h-[70vh]">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 py-16">
          <h1 className="font-display font-bold text-[40px] sm:text-[52px] leading-[1.04] tracking-[-0.02em]">The first edition is on its way.</h1>
          <p className="font-serif text-xl text-ink-2 mt-4">We’re still reading today’s AI news, so you don’t have to. Check back soon, or get it by email.</p>
          <div className="mt-10">
            <SignupSlip id="subscribe" big level="curious" length="standard" />
          </div>
        </div>
      </main>
    );
  }

  const isToday = edition.day === utcToday();
  return (
    <Edition
      day={edition.day}
      stories={edition.stories}
      extras={isToday || edition.fillingUp ? extras : null}
      fillingUp={edition.fillingUp}
      previous={edition.previous}
      next={edition.fillingUp}
      isToday={isToday}
    />
  );
}
