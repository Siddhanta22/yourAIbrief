import { NextResponse } from 'next/server';
import { prisma } from '@/core/prisma';
import { signedInReader } from '@/core/session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Start it again" on Your brief: an unsubscribed reader picks up where they
// left off, with the settings they had. Signing in proved the address.
export async function POST() {
  const reader = await signedInReader();
  if (!reader) return NextResponse.json({ success: false, message: 'Please sign in again.' }, { status: 401 });
  if (!reader.preferredSendTime) {
    return NextResponse.json({ success: false, message: 'There’s no brief to restart yet. Start one from the homepage.' }, { status: 409 });
  }
  await prisma.user.update({ where: { id: reader.id }, data: { isActive: true } });
  return NextResponse.json({ success: true });
}
