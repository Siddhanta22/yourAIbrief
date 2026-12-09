'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { PaperNotice, NoticeTitle, Spinner } from '@/components/paper/Paper';

interface NewsletterSection {
  id: string;
  title: string;
  description?: string;
  articles: any[];
}

interface NewsletterDetail {
  id: string;
  title: string;
  summary: string | null;
  publishedAt: string;
  sections: NewsletterSection[];
}

export default function NewsletterDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { status } = useSession();
  const [newsletter, setNewsletter] = useState<NewsletterDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/');
      return;
    }
    if (status !== 'authenticated') return;

    const fetchNewsletter = async () => {
      try {
        const res = await fetch(`/api/newsletter/${params.id}`);
        const data = await res.json();
        if (data.success) {
          setNewsletter(data.newsletter);
        } else {
          setError(data.message || 'Newsletter not found');
        }
      } catch (e) {
        setError('Failed to load newsletter');
      } finally {
        setLoading(false);
      }
    };
    fetchNewsletter();
  }, [status, params.id, router]);

  if (loading || status === 'loading') {
    return (
      <PaperNotice>
        <Spinner label="Loading this issue…" />
      </PaperNotice>
    );
  }

  if (error || !newsletter) {
    return (
      <PaperNotice>
        <NoticeTitle>{error || 'We couldn’t find this issue.'}</NoticeTitle>
        <Link href="/preferences" className="btn-line mt-8">
          Back to your brief
        </Link>
      </PaperNotice>
    );
  }

  const date = new Date(newsletter.publishedAt).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  return (
    <main className="bg-paper text-ink min-h-[70vh]">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 pt-8 pb-20">
        <Link href="/preferences" className="link-ink text-[15px] text-muted">
          Back to your brief
        </Link>

        <header className="mt-6 pb-8 border-b-[3px] border-ink">
          <p className="text-[15px] text-muted">{date}</p>
          <h1 className="font-display font-bold text-[38px] sm:text-[48px] leading-[1.05] tracking-[-0.02em] mt-2 text-balance [overflow-wrap:break-word]">
            {newsletter.title}
          </h1>
          {newsletter.summary && <p className="font-serif text-xl leading-normal text-ink-2 mt-4">{newsletter.summary}</p>}
        </header>

        {newsletter.sections?.map((section) => (
          <section key={section.id} className="pt-10">
            <h2 className="text-[15px] font-semibold text-accent">{section.title}</h2>
            {section.description && <p className="text-[15px] text-muted mt-1">{section.description}</p>}
            <div className="mt-2 divide-y divide-rule">
              {section.articles?.map((article: any) => (
                <article key={article.id || article.url} className="py-6">
                  <p className="text-sm text-muted">
                    <span className="font-semibold text-ink-2">{article.source}</span>
                    {article.publishedAt && (
                      <span className="ml-3">{new Date(article.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                    )}
                  </p>
                  <h3 className="font-display font-bold text-2xl leading-snug mt-1 [overflow-wrap:break-word]">
                    {article.url ? (
                      <a href={article.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
                        {article.title}
                      </a>
                    ) : (
                      article.title
                    )}
                  </h3>
                  {article.summary && <p className="font-serif text-lg leading-relaxed text-ink-2 mt-2">{article.summary}</p>}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
