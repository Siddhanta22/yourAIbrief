import { redirect } from 'next/navigation';
import Link from 'next/link';
import { latestBriefDay } from '@/core/dailyBriefStore';

export const dynamic = 'force-dynamic';

// /brief always opens the newest day.
export default async function LatestBrief() {
  const day = await latestBriefDay();
  if (day) redirect(`/brief/${day}`);
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6 text-center">
      <p className="text-gray-700 dark:text-neutral-300">
        The first “Today in AI” page is on its way. <Link href="/#subscribe" className="text-blue-600 font-semibold">Get it by email</Link>
      </p>
    </div>
  );
}
