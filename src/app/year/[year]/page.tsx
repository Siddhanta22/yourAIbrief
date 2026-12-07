import type { Metadata } from 'next';
import Link from 'next/link';
import { readRecapShare } from '@/lib/signedLinks';
import { TOPICS } from '@/lib/topics';

type Props = { params: Promise<{ year: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

async function load({ params, searchParams }: Props) {
  const year = Number((await params).year);
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') query.set(k, v);
  return { year, query, recap: Number.isInteger(year) ? readRecapShare(year, query) : null };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { year, query, recap } = await load(props);
  const title = `My ${year} in AI · YourAIbrief`;
  if (!recap) return { title, robots: { index: false } };
  const description = `${recap.briefs} AI briefs and about ${recap.linksOpened} stories read in ${year}.`;
  const image = `/year/${year}/card?${query.toString()}`;
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

function shareLinks(url: string, text: string) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { label: 'X', href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { label: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u}` },
  ];
}

export default async function YearPage(props: Props) {
  const { year, query, recap } = await load(props);
  const pageUrl = `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/year/${year}?${query.toString()}`;
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-white dark:from-neutral-900 dark:via-neutral-900 dark:to-neutral-800 flex items-center justify-center p-6">
      <div className="max-w-lg w-full text-center">
        {recap ? (
          <div className="rounded-3xl bg-white dark:bg-neutral-800 shadow-xl p-8">
            <p className="text-sm font-extrabold tracking-widest uppercase text-blue-600">🎁 My {year} in AI</p>
            <div className="grid grid-cols-2 gap-3 my-6">
              <div className="rounded-2xl bg-blue-50 dark:bg-neutral-700 p-5">
                <div className="text-4xl font-extrabold text-blue-700 dark:text-blue-300">{recap.briefs.toLocaleString('en-US')}</div>
                <div className="text-sm text-gray-500 dark:text-neutral-400">AI briefs received</div>
              </div>
              <div className="rounded-2xl bg-blue-50 dark:bg-neutral-700 p-5">
                <div className="text-4xl font-extrabold text-blue-700 dark:text-blue-300">~{recap.linksOpened.toLocaleString('en-US')}</div>
                <div className="text-sm text-gray-500 dark:text-neutral-400">stories opened</div>
              </div>
            </div>
            {recap.topTopic && (
              <p className="text-gray-700 dark:text-neutral-300">
                Mostly <strong>{TOPIC_LABELS[recap.topTopic] ?? recap.topTopic}</strong>
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-3xl bg-white dark:bg-neutral-800 shadow-xl p-8">
            <h1 className="text-2xl font-extrabold text-gray-900 dark:text-neutral-100">A year in AI</h1>
            <p className="text-gray-600 dark:text-neutral-400 mt-2">This recap link isn’t valid, but you can start your own.</p>
          </div>
        )}
        {recap && (
          <div className="mt-6 flex justify-center gap-2 flex-wrap">
            {shareLinks(pageUrl, `My ${year} in AI: ${recap.briefs} briefs and ~${recap.linksOpened} stories opened 🤖`).map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-lg border border-blue-200 dark:border-neutral-600 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-neutral-700">
                Share on {l.label}
              </a>
            ))}
          </div>
        )}
        <p className="mt-8 text-gray-700 dark:text-neutral-300">The AI news worth knowing, on your topics, in a few minutes.</p>
        <Link href="/" className="inline-block mt-4 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold">
          Get your own AI brief, free
        </Link>
      </div>
    </div>
  );
}
