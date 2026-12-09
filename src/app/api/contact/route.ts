import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { SimpleEmailService } from '@/core/simple-email';
import { LIMITS, clientIp, limiter, retryText } from '@/core/rateLimit';
import { CONTACT_LIMITS } from '@/core/contactLimits';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const contactSchema = z.object({
  name: z.string().trim().min(1, 'Please add your name.').max(CONTACT_LIMITS.name, `Please keep your name under ${CONTACT_LIMITS.name} characters.`),
  email: z.string().trim().pipe(z.email('Please enter a valid email address.').max(254)),
  subject: z.string().trim().min(1, 'Please add a subject.').max(CONTACT_LIMITS.subject, `Please keep the subject under ${CONTACT_LIMITS.subject} characters.`),
  message: z
    .string()
    .trim()
    .min(10, 'Please write at least 10 characters.')
    .max(CONTACT_LIMITS.message, `Please keep the message under ${CONTACT_LIMITS.message.toLocaleString('en-US')} characters.`),
});

// Sends the message to our inbox, with Reply-To set to the sender. Nothing is
// sent to the address typed in, so the form can't be used to email strangers.
export async function POST(req: NextRequest) {
  const parsed = contactSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // A field's own message, or a plain one when the request itself was broken.
    const message = issue.path.length > 0 ? issue.message : 'Please fill in every field and try again.';
    return NextResponse.json({ success: false, message }, { status: 400 });
  }

  const allowed = await limiter().hit(LIMITS.contactPerIp, clientIp(req.headers));
  if (!allowed.ok) {
    return NextResponse.json(
      { success: false, message: `You’ve sent a few messages already. ${retryText(allowed.retryAfterSec)}` },
      { status: 429, headers: { 'Retry-After': String(allowed.retryAfterSec) } }
    );
  }

  const { name, email, subject, message } = parsed.data;
  const sent = await new SimpleEmailService().sendContactFormNotification(email, name, subject, message);
  if (!sent) {
    return NextResponse.json(
      { success: false, message: 'Your message didn’t go through. Please copy it and try again, or email hello@youraibrief.com.' },
      { status: 502 }
    );
  }
  return NextResponse.json({ success: true, message: 'Thanks! We read every message and reply to the address you gave.' });
}
