import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Old "Manage your brief" link on the site: settings now live on Your brief,
// which signs the reader in itself.
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL('/preferences', process.env.NEXTAUTH_URL || request.nextUrl.origin));
}
