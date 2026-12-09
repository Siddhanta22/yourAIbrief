import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { verifyUnsubscribe } from '@/core/signedLinks';
import { SimpleEmailService } from '@/core/simple-email';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/core/authOptions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Unsubscribes the address in a signed link from one of our emails, or the
// signed-in user's own address. Callers:
//  - mail clients' one-click unsubscribe (RFC 8058): POST to the List-Unsubscribe
//    URL, email and sig in the query string, form body "List-Unsubscribe=One-Click"
//  - the /unsubscribe page: POST JSON { email, sig, reason }, sig optional when signed in
export async function POST(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const body =
    request.headers.get('content-type')?.includes('application/json')
      ? await request.json().catch(() => ({}))
      : {};

  const email = String(query.get('email') ?? body.email ?? '');
  const sig = query.get('sig') ?? body.sig ?? null;
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 500) : 'one-click';

  if (!email || !(verifyUnsubscribe(email, sig) || (await isSignedInAs(email)))) {
    const message = sig
      ? 'This unsubscribe link doesn’t work any more. Use the one at the bottom of your latest brief, or sign in and try again.'
      : 'To unsubscribe, use the link at the bottom of any of our emails, or sign in as this address first.';
    return NextResponse.json({ success: false, message }, { status: 403 });
  }

  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
  if (!user || !user.isActive) {
    // Already gone: report success so the link is safe to click twice.
    return NextResponse.json({ success: true, message: 'You are unsubscribed.' });
  }

  await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
  await prisma.userAnalytics.create({ data: { userId: user.id, eventType: 'unsubscribe', eventData: { reason } } });

  await new SimpleEmailService().sendUnsubscribeConfirmation(user.email, user.name || undefined).catch((error) => {
    console.error('[Unsubscribe] confirmation email failed:', error);
  });

  return NextResponse.json({ success: true, message: 'You have been unsubscribed.' });
}

async function isSignedInAs(email: string): Promise<boolean> {
  const session = await getServerSession(authOptions);
  return !!session?.user?.email && session.user.email.toLowerCase() === email.toLowerCase();
}
