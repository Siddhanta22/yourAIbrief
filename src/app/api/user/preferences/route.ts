import { NextRequest, NextResponse } from 'next/server';
import { STORY_TOPIC_IDS, isStoryTopicId } from '@/lib/taxonomy';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { z } from 'zod';
import { TOPIC_IDS } from '@/lib/topics';
import { isKnownTimezone } from '@/lib/subscribeInput';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const updateSchema = z.object({
  name: z.string().trim().max(100).optional(),
  frequency: z.enum(['daily', 'weekly', 'monthly']).optional(),
  preferredSendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)').optional(),
  topics: z
    .array(z.string())
    .max(20)
    .transform((ids) => [...new Set(ids)].filter((id) => (TOPIC_IDS as readonly string[]).includes(id)))
    .optional(),
  timezone: z.string().max(64).refine(isKnownTimezone, 'Unknown timezone').optional(),
});

export async function GET() {
  try {
    // Get user from session instead of email query param
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      return NextResponse.json({ 
        success: false, 
        message: 'Unauthorized' 
      }, { 
        status: 401
      });
    }
    
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      include: { userInterests: true }
    });

    if (!user) {
      return NextResponse.json({
        success: false,
        message: 'User not found'
      }, {
        status: 404
      });
    }

    const [newslettersReceived, lastDelivery] = await Promise.all([
      prisma.emailLog.count({
        where: { to: user.email, status: { in: ['SENT', 'DELIVERED'] } },
      }),
      prisma.emailLog.findFirst({
        where: { to: user.email, status: { in: ['SENT', 'DELIVERED'] } },
        orderBy: { sentAt: 'desc' },
        select: { sentAt: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      name: user.name,
      isActive: user.isActive,
      emailConfirmed: !!user.emailVerified,
      timezone: user.timezone ?? 'UTC',
      preferredSendTime: user.preferredSendTime ?? null,
      preferences: user.preferences ?? {},
      topics: user.userInterests.map(ui => ui.category),
      stats: {
        newslettersReceived,
        memberSince: user.createdAt,
        lastDelivery: lastDelivery?.sentAt ?? null,
      },
    });
  } catch (error) {
    console.error('Get preferences error:', error);
    return NextResponse.json({ 
      success: false, 
      message: 'Failed to fetch preferences',
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { 
      status: 500
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    // Get user from session instead of email from request body
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      return NextResponse.json({ 
        success: false, 
        message: 'Unauthorized' 
      }, { 
        status: 401
      });
    }

    let body;
    try {
      body = await req.json();
    } catch (jsonError) {
      return NextResponse.json({
        success: false,
        message: 'Invalid JSON in request body'
      }, { 
        status: 400
      });
    }

    const { name, frequency, preferredSendTime, topics, timezone } = updateSchema.parse(body);
    const email = session.user.email;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (!existing) {
      return NextResponse.json({ 
        success: false, 
        message: 'User not found' 
      }, { 
        status: 404
      });
    }

    const newPrefs: any = { ...(existing.preferences as any) };
    if (frequency) newPrefs.frequency = frequency;

    let updated;
    if (Array.isArray(topics)) {
      updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { email },
          data: {
            name: name !== undefined ? name : existing.name,
            preferredSendTime: preferredSendTime ?? existing.preferredSendTime ?? null,
            preferences: newPrefs,
            ...(timezone ? { timezone } : {}),
          },
        });
        // Old-style topic picks only: rows for the new topics hold the reader's
        // More / Normal / Less settings, set on /preferences.
        const oldPicks = topics.filter((category: string) => !isStoryTopicId(category));
        await tx.userInterest.deleteMany({ where: { userId: u.id, category: { notIn: [...STORY_TOPIC_IDS] } } });
        if (oldPicks.length > 0) {
          await tx.userInterest.createMany({
            data: oldPicks.map((category: string) => ({ userId: u.id, category })),
            skipDuplicates: true,
          });
        }
        return u;
      });
    } else {
      updated = await prisma.user.update({
        where: { email },
        data: {
          name: name !== undefined ? name : existing.name,
          preferredSendTime: preferredSendTime ?? existing.preferredSendTime ?? null,
          preferences: newPrefs,
          ...(timezone ? { timezone } : {}),
        },
      });
    }

    const interests = await prisma.userInterest.findMany({ where: { userId: updated.id } });
    return NextResponse.json({ 
      success: true, 
      user: { 
        email: updated.email, 
        name: updated.name, 
        preferredSendTime: updated.preferredSendTime, 
        preferences: updated.preferences, 
        topics: interests.map(i => i.category) 
      } 
    });
  } catch (e) {
    console.error('Preferences update error:', e);
    
    // Handle Zod validation errors
    if (e instanceof z.ZodError) {
      return NextResponse.json({ 
        success: false, 
        message: 'Invalid request data',
        errors: e.errors
      }, { 
        status: 400
      });
    }
    
    return NextResponse.json({ 
      success: false, 
      message: 'Failed to update preferences',
      error: e instanceof Error ? e.message : 'Unknown error'
    }, { 
      status: 500
    });
  }
}
