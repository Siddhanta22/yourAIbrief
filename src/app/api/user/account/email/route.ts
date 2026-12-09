import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { signedInReader } from '@/core/session';
import { accountActions } from '@/core/accountStore';
import { clientIp } from '@/core/rateLimit';
import { normalizeEmail } from '@/core/signInCode';
import { codeLimit, refused, signInFirst, tryAgain } from '../answer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Moving the brief to a new address: a code to the current address (start),
// then one to the new address (current), then the change itself (new).
const bodySchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('start'), newEmail: z.string().max(254) }),
  z.object({ step: z.enum(['current', 'new']), newEmail: z.string().max(254), code: z.string().max(12) }),
]);

export async function POST(request: NextRequest) {
  const reader = await signedInReader();
  if (!reader) return signInFirst();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return tryAgain();
  const body = parsed.data;
  const actions = accountActions();
  const newEmail = normalizeEmail(body.newEmail);

  if (body.step === 'start') {
    const limited = await codeLimit(reader.email, request);
    if (limited) return limited;
    const result = await actions.startEmailChange(reader, newEmail);
    return result === 'sent' ? NextResponse.json({ success: true, sentTo: reader.email }) : refused(result);
  }

  if (body.step === 'current') {
    const limited = await codeLimit(newEmail, request);
    if (limited) return limited;
    const result = await actions.confirmCurrentEmail(reader, newEmail, body.code, clientIp(request.headers));
    return result === 'sent' ? NextResponse.json({ success: true, sentTo: newEmail }) : refused(result);
  }

  const result = await actions.confirmNewEmail(reader, newEmail, body.code, clientIp(request.headers));
  return result === 'changed' ? NextResponse.json({ success: true, email: newEmail }) : refused(result);
}
