import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { signedInReader } from '@/core/session';
import { accountActions } from '@/core/accountStore';
import { clientIp } from '@/core/rateLimit';
import { codeLimit, refused, signInFirst, tryAgain } from '../answer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Erasing the account: a code to the reader's address (start), then the code
// back (confirm). The page asks "are you sure?" before sending the code.
const bodySchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('start') }),
  z.object({ step: z.literal('confirm'), code: z.string().max(12) }),
]);

export async function POST(request: NextRequest) {
  const reader = await signedInReader();
  if (!reader) return signInFirst();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return tryAgain();
  const actions = accountActions();

  if (parsed.data.step === 'start') {
    const limited = await codeLimit(reader.email, request);
    if (limited) return limited;
    const result = await actions.startDelete(reader);
    return result === 'sent' ? NextResponse.json({ success: true, sentTo: reader.email }) : refused(result);
  }

  const result = await actions.confirmDelete(reader, parsed.data.code, clientIp(request.headers));
  return result === 'deleted' ? NextResponse.json({ success: true }) : refused(result);
}
