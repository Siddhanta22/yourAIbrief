import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { SimpleEmailService } from '@/lib/simple-email';
import { allowCodeEmail, signInCodes } from '@/lib/verificationToken';
import { clientIp, retryText } from '@/lib/rateLimit';
import { normalizeEmail } from '@/lib/signInCode';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const emailSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });

// Emails a six-digit sign-in code to an existing reader. Unknown addresses get
// the same answer and no email, so this can't be used to find out who reads.
export async function POST(request: NextRequest) {
  const parsed = emailSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: 'Please enter a valid email address.' }, { status: 400 });
  }
  const email = normalizeEmail(parsed.data.email);

  const allowed = await allowCodeEmail(email, clientIp(request.headers));
  if (!allowed.ok) {
    return NextResponse.json(
      { success: false, message: `That’s a lot of codes. ${retryText(allowed.retryAfterSec)}` },
      { status: 429, headers: { 'Retry-After': String(allowed.retryAfterSec) } }
    );
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { name: true } });
  if (user) {
    const code = await signInCodes().issue(email);
    const sent = await new SimpleEmailService().sendSignInCode(email, code, user.name ?? undefined);
    if (!sent) {
      return NextResponse.json({ success: false, message: 'We couldn’t send your code just now. Please try again in a minute.' }, { status: 502 });
    }
  }
  return NextResponse.json({ success: true });
}
