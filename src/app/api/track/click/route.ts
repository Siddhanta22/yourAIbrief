import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyClick } from '@/lib/signedLinks';

export const dynamic = 'force-dynamic';

// Records a click, then forwards to the article. Only links we signed when
// building the email are followed, so this can't be used as an open redirect.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const newsletterId = params.get('nId') ?? '';
  const targetUrl = params.get('url') ?? '';

  if (!targetUrl || !verifyClick(newsletterId, targetUrl, params.get('sig'))) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  try {
    await prisma.newsletterAnalytics.upsert({
      where: { newsletterId },
      create: { newsletterId, clicks: 1 },
      update: { clicks: { increment: 1 } },
    });
  } catch (error) {
    console.error('[Track Click] Failed to record click:', error);
  }

  return NextResponse.redirect(targetUrl);
}
