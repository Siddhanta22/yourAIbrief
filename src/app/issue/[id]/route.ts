import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { verifyView } from '@/core/signedLinks';
import { renderNewsletterEmail } from '@/core/newsletterEmail';
import { readerPrefs } from '@/core/readerPrefs';
import type { NewsletterSection } from '@/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "View in browser": the reader's own issue as emailed. Its links
// act for that reader, so it needs the signed link, is never cached by
// shared caches, and is kept out of search engines.
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

function notFound() {
  return new NextResponse(
    '<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font-family:sans-serif;padding:40px;text-align:center">We couldn’t find that issue. <a href="/">Go to YourAIbrief</a></p>',
    { status: 404, headers: HEADERS }
  );
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!verifyView(id, request.nextUrl.searchParams.get('sig'))) return notFound();

  const issue = await prisma.newsletter.findUnique({
    where: { id },
    select: {
      title: true,
      summary: true,
      html: true,
      sections: true,
      publishedAt: true,
      subscriptions: { select: { user: { select: { email: true, name: true, timezone: true, preferences: true } } }, take: 1 },
    },
  });
  if (!issue) return notFound();

  if (issue.html) return new NextResponse(issue.html, { headers: HEADERS });

  // Issues sent before copies were kept: rebuilt from their stories, so
  // per-issue touches (issue number, extra boxes, banners) are missing.
  const user = issue.subscriptions[0]?.user;
  if (!user) return notFound();
  try {
    const rebuilt = renderNewsletterEmail(
      { id, title: issue.title, summary: issue.summary, sections: issue.sections as unknown as NewsletterSection[] },
      {
        baseUrl: process.env.NEXTAUTH_URL || request.nextUrl.origin,
        recipient: { email: user.email, name: user.name },
        frequency: readerPrefs(user.preferences).frequency,
        date: issue.publishedAt,
        timeZone: user.timezone ?? undefined,
      }
    );
    return new NextResponse(rebuilt.html, { headers: HEADERS });
  } catch (error) {
    console.error('[Issue view] could not rebuild issue', id, error);
    return notFound();
  }
}
