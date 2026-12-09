import { NextRequest } from 'next/server';
import { readRecapShare } from '@/core/signedLinks';
import { topicLabel } from '@/core/taxonomy';
import { yearCardImage } from '@/components/share/cards';

// The preview image shown when a recap link is shared.
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string }> }) {
  const year = Number((await params).year);
  const recap = Number.isInteger(year) ? readRecapShare(year, request.nextUrl.searchParams) : null;
  if (!recap) return new Response('Not found', { status: 404 });
  return yearCardImage({
    year,
    briefs: recap.briefs.toLocaleString('en-US'),
    opened: recap.linksOpened.toLocaleString('en-US'),
    topic: recap.topTopic ? topicLabel(recap.topTopic) : null,
  });
}
