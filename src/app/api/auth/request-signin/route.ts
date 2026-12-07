import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SimpleEmailService } from '@/lib/simple-email';
import { createSignInToken, buildVerifyLink } from '@/lib/verificationToken';

export const dynamic = 'force-dynamic';

// Sends a one-time sign-in link for an existing account. Used by the
// homepage "returning user" path instead of establishing a session directly.
export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return NextResponse.json(
        { success: false, message: 'Valid email is required' },
        { status: 400 }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // Don't reveal whether the account exists.
    if (!user) {
      return NextResponse.json(
        { success: true, message: 'If an account exists for that email, a sign-in link has been sent.' }
      );
    }

    const token = await createSignInToken(normalizedEmail);
    const baseUrl = process.env.NEXTAUTH_URL || request.nextUrl.origin;
    const link = buildVerifyLink(normalizedEmail, token, baseUrl);

    const emailService = new SimpleEmailService();
    const sent = await emailService.sendSignInEmail(normalizedEmail, link, user.name || undefined);

    if (!sent) {
      console.error(`[Request Signin] Failed to send sign-in email to ${normalizedEmail}`);
      return NextResponse.json(
        { success: false, message: 'Failed to send sign-in email. Please try again later.' },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { success: true, message: 'Check your email for a sign-in link.' }
    );
  } catch (error) {
    console.error('[Request Signin] Error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to send sign-in email' },
      { status: 500 }
    );
  }
}
