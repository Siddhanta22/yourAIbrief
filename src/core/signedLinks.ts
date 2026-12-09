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

// Your brief, from an email. The signed link lets the reader take its `offer`
// (one one-tap change, confirmed with a tap: security scanners open every link
// in an email, so a link alone never changes anything); seeing or changing the
// rest of their settings needs the device signed in.
export type PreferencesOffer = 'quick' | 'deep' | 'pause' | 'less' | 'builder' | 'add' | 'stay' | 'weekly';

export function buildPreferencesUrl(baseUrl: string, email: string, offer?: PreferencesOffer, topic?: string): string {
  const url = new URL('/preferences', baseUrl);
  url.searchParams.set('email', email);
  url.searchParams.set('sig', sign('preferences', email));
  if (offer) url.searchParams.set('offer', offer);
  if (topic) url.searchParams.set('topic', topic);
  return url.toString();
}

export function verifyPreferences(email: string, sig: string | null | undefined): boolean {
  return matches(sign('preferences', email), sig);
}

// "Your year in AI" share page. The link carries only the reader's numbers,
// signed so they can't be edited; no address or account id is in it.
export interface RecapNumbers {
  year: number;
  briefs: number;
  linksOpened: number;
  topTopic: string | null;
}

export function buildRecapShareUrl(baseUrl: string, recap: RecapNumbers): string {
  const url = new URL(`/year/${recap.year}`, baseUrl);
  url.searchParams.set('b', String(recap.briefs));
  url.searchParams.set('l', String(recap.linksOpened));
  if (recap.topTopic) url.searchParams.set('t', recap.topTopic);
  url.searchParams.set('sig', sign('recap', String(recap.year), String(recap.briefs), String(recap.linksOpened), recap.topTopic ?? ''));
  return url.toString();
}

export function readRecapShare(year: number, params: URLSearchParams): RecapNumbers | null {
  const b = params.get('b') ?? '';
  const l = params.get('l') ?? '';
  const t = params.get('t') ?? '';
  if (!/^\d{1,6}$/.test(b) || !/^\d{1,7}$/.test(l)) return null;
  if (!matches(sign('recap', String(year), b, l, t), params.get('sig'))) return null;
  return { year, briefs: Number(b), linksOpened: Number(l), topTopic: t || null };
}

// 👍 / 👎 under each story. The link opens a page that records the vote with a
// POST, so a scanner opening the link records nothing.
export type Vote = 'up' | 'down';

export interface VoteLink {
  newsletterId: string;
  url: string;
  vote: Vote;
}

export function buildVoteUrl(baseUrl: string, newsletterId: string, articleUrl: string, vote: Vote): string {
  const url = new URL('/feedback', baseUrl);
  url.searchParams.set('n', newsletterId);
  url.searchParams.set('u', articleUrl);
  url.searchParams.set('v', vote);
  url.searchParams.set('sig', sign('vote', newsletterId, articleUrl, vote));
  return url.toString();
}

export function readVote(params: URLSearchParams): VoteLink | null {
  const newsletterId = params.get('n') ?? '';
  const url = params.get('u') ?? '';
  const vote = params.get('v');
  if (!newsletterId || !url || (vote !== 'up' && vote !== 'down')) return null;
  if (!matches(sign('vote', newsletterId, url, vote), params.get('sig'))) return null;
  return { newsletterId, url, vote };
}

// The quiz page for one reader's issue and one day's quiz. The signature covers
// the issue (which names the reader) and the quiz; which answer was tapped is
// not secret, and only the first answer to each question counts.
export interface QuizLink {
  newsletterId: string;
  extrasId: string;
  question: number | null;
  choice: number | null;
}

export function buildQuizUrl(baseUrl: string, newsletterId: string, extrasId: string, answer?: { question: number; choice: number }): string {
  const url = new URL('/quiz', baseUrl);
  url.searchParams.set('n', newsletterId);
  url.searchParams.set('x', extrasId);
  url.searchParams.set('sig', sign('quiz', newsletterId, extrasId));
  if (answer) {
    url.searchParams.set('q', String(answer.question));
    url.searchParams.set('a', String(answer.choice));
  }
  return url.toString();
}

export function readQuiz(params: URLSearchParams): QuizLink | null {
  const newsletterId = params.get('n') ?? '';
  const extrasId = params.get('x') ?? '';
  if (!newsletterId || !extrasId || !matches(sign('quiz', newsletterId, extrasId), params.get('sig'))) return null;
  const index = (key: string) => {
    const v = params.get(key);
    return v !== null && /^[0-2]$/.test(v) ? Number(v) : null;
  };
  const question = index('q');
  const choice = index('a');
  return { newsletterId, extrasId, question: choice === null ? null : question, choice: question === null ? null : choice };
}

// "View in browser": one reader's own issue on the web. Private to whoever
// has the email, so the link is signed and the page is never indexed.
export function buildViewUrl(baseUrl: string, newsletterId: string): string {
  const url = new URL(`/issue/${encodeURIComponent(newsletterId)}`, baseUrl);
  url.searchParams.set('sig', sign('view', newsletterId));
  return url.toString();
}

export function verifyView(newsletterId: string, sig: string | null | undefined): boolean {
  return matches(sign('view', newsletterId), sig);
}
