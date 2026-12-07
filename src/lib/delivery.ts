import { prisma } from '@/lib/prisma';
import { ContentCurationService } from '@/lib/content-curation';
import { SimpleEmailService } from '@/lib/simple-email';
import { renderNewsletterEmail } from '@/lib/newsletterEmail';
import { applyPreferenceChange, readerPrefs, storiesPerSection } from '@/lib/readerPrefs';

export interface DeliverableUser {
  id: string;
  email: string;
  name: string | null;
  timezone?: string | null;
  preferences: unknown;
  userInterests: { category: string }[];
}

export type DeliveryResult = 'sent' | 'empty' | 'failed';

const curation = new ContentCurationService();

// Curates, stores and emails one issue to one user. The issue row is kept only
// if the email actually went out, and an issue with no stories is never sent.
export async function deliverIssue(user: DeliverableUser, opts: { title?: string; now?: Date } = {}): Promise<DeliveryResult> {
  const now = opts.now ?? new Date();
  const title = opts.title ?? 'Your AI Brief';
  const interests = user.userInterests.map((i) => i.category);

  const prefs = readerPrefs(user.preferences);
  // A pause that has run out: this is the first issue back.
  const welcomeBack = prefs.pausedUntil !== null && new Date(prefs.pausedUntil).getTime() <= now.getTime();

  const curated = await curation.curateContent(interests, now, {
    perSection: storiesPerSection(prefs.length),
    extraStories: prefs.extraStories,
  });
  if (curated.articles.length === 0) return 'empty';

  const issue = await prisma.newsletter.create({
    data: {
      title,
      content: { sections: curated.sections, summary: curated.summary, metadata: curated.metadata } as any,
      summary: curated.summary,
      isPublished: true,
      sections: curated.sections as any,
      metadata: curated.metadata as any,
      tags: curated.metadata.categories,
      subscriptions: { create: { userId: user.id } },
    },
  });

  try {
    // Includes this issue, so the first one a subscriber gets is #1.
    const issueNumber = await prisma.newsletterSubscription.count({ where: { userId: user.id } });
    const email = renderNewsletterEmail(
      { id: issue.id, title, summary: curated.summary, sections: curated.sections },
      {
        baseUrl: process.env.NEXTAUTH_URL || 'http://localhost:3000',
        recipient: { email: user.email, name: user.name },
        frequency: prefs.frequency,
        length: prefs.length,
        welcomeBack,
        interests,
        date: now,
        timeZone: user.timezone ?? undefined,
        issueNumber,
      }
    );
    await new SimpleEmailService().sendNewsletter(user.email, email);
  } catch (error) {
    await prisma.newsletter.delete({ where: { id: issue.id } }).catch(() => {});
    await prisma.emailLog
      .create({
        data: {
          to: user.email,
          subject: title,
          status: 'FAILED',
          metadata: { userId: user.id, error: error instanceof Error ? error.message : String(error) },
        },
      })
      .catch((logError) => console.error('[Delivery] could not log failure:', logError));
    return 'failed';
  }

  // The email is out; a logging problem must not turn this into a failure.
  await prisma.emailLog
    .create({
      data: { to: user.email, subject: title, status: 'SENT', metadata: { userId: user.id, newsletterId: issue.id } },
    })
    .catch((logError) => console.error('[Delivery] could not log send:', logError));

  if (welcomeBack) {
    // Welcome them back only once.
    await prisma.user
      .update({ where: { id: user.id }, data: { preferences: applyPreferenceChange(user.preferences, { resume: true }, now) as any } })
      .catch((error) => console.error('[Delivery] could not clear finished pause:', error));
  }
  return 'sent';
}
