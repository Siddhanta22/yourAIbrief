import type { Metadata } from 'next';
import Link from 'next/link';
import { readRecapShare } from '@/core/signedLinks';
import { topicLabel } from '@/core/taxonomy';

type Props = { params: Promise<{ year: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };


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
    <main className="bg-paper text-ink min-h-[70vh] px-5 py-14 sm:py-20">
      <div className="max-w-xl mx-auto">
        {recap ? (
          <section className="border-t-[3px] border-b-[3px] border-ink py-8">
            <p className="text-sm font-semibold text-accent">My {year} in AI</p>
            <div className="grid grid-cols-2 mt-6 divide-x divide-rule">
              <div className="pr-6">
                <div className="font-display font-extrabold text-6xl leading-none">{recap.briefs.toLocaleString('en-US')}</div>
                <div className="text-[15px] text-muted mt-2">AI briefs received</div>
              </div>
              <div className="pl-6">
                <div className="font-display font-extrabold text-6xl leading-none">~{recap.linksOpened.toLocaleString('en-US')}</div>
                <div className="text-[15px] text-muted mt-2">stories opened</div>
              </div>
            </div>
            {recap.topTopic && (
              <p className="font-serif text-xl text-ink-2 mt-8">
                Mostly <strong className="text-ink">{topicLabel(recap.topTopic)}</strong>.
              </p>
            )}
          </section>
        ) : (
          <section className="border-t-[3px] border-ink pt-8">
            <h1 className="font-display font-bold text-[34px] leading-tight">A year in AI</h1>
            <p className="font-serif text-lg text-ink-2 mt-3">This recap link isn’t valid, but you can start your own.</p>
          </section>
        )}
        {recap && (
          <div className="mt-6 flex flex-wrap gap-2">
            {shareLinks(pageUrl, `My ${year} in AI: ${recap.briefs} briefs and ~${recap.linksOpened} stories opened 🤖`).map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="btn-line min-h-10 px-4 text-sm">
                Share on {l.label}
              </a>
            ))}
          </div>
        )}
        <div className="mt-12">
          <p className="font-serif text-lg text-ink-2">The AI news worth knowing, on your topics, in a few minutes.</p>
          <Link href="/#subscribe" className="btn-red mt-4">
            Get your own brief. It’s free.
          </Link>
        </div>
      </div>
    </main>
  );
}
