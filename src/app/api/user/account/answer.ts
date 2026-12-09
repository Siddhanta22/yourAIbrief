import { NextRequest, NextResponse } from 'next/server';
import { allowCodeEmail } from '@/core/verificationToken';
import { clientIp, retryText } from '@/core/rateLimit';
import type { ConfirmResult, StartResult } from '@/core/accountActions';

// What the reader is told for each answer from AccountActions, shared by the
// change-email and delete routes.

const REPLIES: Partial<Record<StartResult | ConfirmResult, [number, string]>> = {
  invalid: [400, 'Please enter a valid email address.'],
  same: [400, 'That’s the address your brief already goes to.'],
  taken: [409, 'That address already gets the brief. Use a different one.'],
  unsent: [502, 'We couldn’t send your code just now. Please try again in a minute.'],
  wrong: [400, 'That code isn’t right. Check the email and try again.'],
  locked: [429, 'Too many tries. Wait a few minutes, then ask for a new code.'],
};

export const signInFirst = () => NextResponse.json({ success: false, signIn: true }, { status: 401 });
export const tryAgain = () => NextResponse.json({ success: false, message: 'That didn’t go through. Try again in a minute.' }, { status: 400 });

export function refused(result: StartResult | ConfirmResult) {
  const [status, message] = REPLIES[result] ?? [500, 'Something went wrong on our side. Please try again in a minute.'];
  return NextResponse.json({ success: false, message }, { status });
}

// Null when we may send another code to this address; the reply otherwise.
export async function codeLimit(email: string, request: NextRequest) {
  const allowed = await allowCodeEmail(email, clientIp(request.headers));
  if (allowed.ok) return null;
  return NextResponse.json(
    { success: false, message: `That’s a lot of codes. ${retryText(allowed.retryAfterSec)}` },
    { status: 429, headers: { 'Retry-After': String(allowed.retryAfterSec) } }
  );
}
