import crypto from 'crypto';

// Links in emails carry an HMAC so they can't be edited to act on someone else's
// address (unsubscribe) or to bounce readers to an arbitrary site (click tracking).
// The purpose is part of the signed message, so one kind of link can't stand in for another.

function secret(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('NEXTAUTH_SECRET is required to sign email links');
  return s;
}

function sign(purpose: string, ...parts: string[]): string {
  return crypto.createHmac('sha256', secret()).update([purpose, ...parts].join('\n')).digest('base64url');
}

function matches(expected: string, given: string | null | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// The page a reader lands on from the email's "Unsubscribe" link.
export function buildUnsubscribeUrl(baseUrl: string, email: string): string {
  return unsubscribeUrlAt('/unsubscribe', baseUrl, email);
}

// The List-Unsubscribe header target: mail clients POST here for one-click unsubscribe.
export function buildOneClickUnsubscribeUrl(baseUrl: string, email: string): string {
  return unsubscribeUrlAt('/api/unsubscribe', baseUrl, email);
}

function unsubscribeUrlAt(path: string, baseUrl: string, email: string): string {
  const url = new URL(path, baseUrl);
  url.searchParams.set('email', email);
  url.searchParams.set('sig', sign('unsubscribe', email));
  return url.toString();
}

export function verifyUnsubscribe(email: string, sig: string | null | undefined): boolean {
  return matches(sign('unsubscribe', email), sig);
}

export function buildClickUrl(baseUrl: string, newsletterId: string, articleUrl: string): string {
  const url = new URL('/api/track/click', baseUrl);
  url.searchParams.set('nId', newsletterId);
  url.searchParams.set('url', articleUrl);
  url.searchParams.set('sig', sign('click', newsletterId, articleUrl));
  return url.toString();
}

export function verifyClick(newsletterId: string, articleUrl: string, sig: string | null | undefined): boolean {
  return matches(sign('click', newsletterId, articleUrl), sig);
}

// A reader's own settings page, no sign-in needed. `offer` highlights one change
// for the reader to confirm (security scanners open every link in an email, so a
// link alone never changes anything).
export type PreferencesOffer = 'quick' | 'deep' | 'pause';

export function buildPreferencesUrl(baseUrl: string, email: string, offer?: PreferencesOffer): string {
  const url = new URL('/preferences', baseUrl);
  url.searchParams.set('email', email);
  url.searchParams.set('sig', sign('preferences', email));
  if (offer) url.searchParams.set('offer', offer);
  return url.toString();
}

export function verifyPreferences(email: string, sig: string | null | undefined): boolean {
  return matches(sign('preferences', email), sig);
}
