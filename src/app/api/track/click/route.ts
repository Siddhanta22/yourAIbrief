import { NextRequest, NextResponse, after } from 'next/server';
import { prisma } from '@/core/prisma';
import { verifyClick } from '@/core/signedLinks';
import { STORY_CLICK, clickedStory } from '@/core/storyClicks';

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

  // Which reader clicked which story, recorded after the redirect so the reader
  // isn't kept waiting. Issues are built per reader, so the issue's one
  // subscription names the reader.
  after(async () => {
    try {
      const issue = await prisma.newsletter.findUnique({
        where: { id: newsletterId },
        select: {
          sections: true,
          subscriptions: { select: { userId: true }, take: 1 },
        },
      });
      const story = issue ? clickedStory(issue.sections, targetUrl) : null;
      const userId = issue?.subscriptions[0]?.userId;
      if (story && userId) {
        await prisma.userAnalytics.create({
          data: {
            userId,
            eventType: STORY_CLICK,
            eventData: {
              newsletterId,
              url: story.url,
              title: story.title,
              topic: story.topic,
              section: story.section,
            },
          },
        });
      }
    } catch (error) {
      console.error('[Track Click] Failed to record story click:', error);
    }
  });

  return NextResponse.redirect(targetUrl);
}
