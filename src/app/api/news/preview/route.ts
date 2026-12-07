import { NextRequest, NextResponse } from 'next/server';
import { ContentCurationService } from '@/lib/content-curation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// A cold start builds the article pool from every feed before answering.
export const maxDuration = 60;

const PAGE_SIZE = 6;

// Homepage preview feed. Fails soft: on any upstream problem it returns an empty
// page so the UI just stops paginating instead of showing an error.
export async function GET(request: NextRequest) {
  const page = Math.max(1, parseInt(request.nextUrl.searchParams.get('page') || '1', 10) || 1);

  try {
    const { articles, totalResults } = await new ContentCurationService().fetchContent(page, PAGE_SIZE);
    return NextResponse.json({
      success: true,
      articles: articles.map((a) => ({ ...a, publishedAt: new Date(a.publishedAt).toISOString() })),
      pagination: {
        currentPage: page,
        pageSize: PAGE_SIZE,
        totalPages: Math.ceil(totalResults / PAGE_SIZE),
        totalArticles: totalResults,
      },
    });
  } catch (error) {
    console.error('[News Preview] failed:', error);
    return NextResponse.json({
      success: true,
      articles: [],
      pagination: { currentPage: page, pageSize: PAGE_SIZE, totalPages: 0, totalArticles: 0 },
    });
  }
}
