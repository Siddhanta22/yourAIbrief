import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The database and the session, in memory: who is signed in, and every save.
const db = vi.hoisted(() => ({
  readers: new Map<string, { id: string; email: string; isActive: boolean; preferences: Record<string, unknown> }>(),
  signedIn: null as string | null,
  saves: [] as { id: string; change: Record<string, unknown> }[],
  pastAsked: [] as (number | undefined)[],
}));

vi.mock('@/core/session', () => ({
  signedInReader: async () => (db.signedIn ? db.readers.get(db.signedIn) ?? null : null),
}));
vi.mock('@/core/readerStore', () => ({
  readerByEmail: async (email: string) => [...db.readers.values()].find((r) => r.email === email.toLowerCase()) ?? null,
  readerView: async (r: { email: string }, opts: { past?: number } = {}) => {
    db.pastAsked.push(opts.past);
    return { email: r.email, name: 'Sam', topics: {} };
  },
  saveReader: async (r: { id: string }, change: Record<string, unknown>) => void db.saves.push({ id: r.id, change }),
}));

import { GET, POST } from './route';
import { buildPreferencesUrl } from '@/core/signedLinks';

beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret';
});
beforeEach(() => {
  db.readers.clear();
  db.readers.set('u1', { id: 'u1', email: 'sam@example.com', isActive: true, preferences: { dayOfWeek: 'Tuesday' } });
  db.readers.set('u2', { id: 'u2', email: 'gone@example.com', isActive: false, preferences: {} });
  db.signedIn = null;
  db.saves = [];
  db.pastAsked = [];
});

const sigFor = (email: string) => new URL(buildPreferencesUrl('https://brief.example', email)).searchParams.get('sig')!;
const get = (query = '') => GET(new NextRequest(`https://brief.example/api/preferences${query}`));
const post = (body: unknown) =>
  POST(new NextRequest('https://brief.example/api/preferences', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }));

describe('GET /api/preferences', () => {
  it('shows nothing to someone who isn’t signed in, even with the email link', async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, signIn: true });
  });

  it('shows the signed-in reader their own settings', async () => {
    db.signedIn = 'u1';
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).reader.email).toBe('sam@example.com');
  });

  it('shows more past briefs only for a whole number asked for', async () => {
    db.signedIn = 'u1';
    for (const q of ['?past=20', '?past=2.5', '?past=-5', '?past=lots']) expect((await get(q)).status).toBe(200);
    expect(db.pastAsked).toEqual([20, undefined, undefined, undefined]);
  });
});

describe('POST /api/preferences from an email button, not signed in', () => {
  it('makes the one small change the button stands for, and shows no settings back', async () => {
    const res = await post({ email: 'sam@example.com', sig: sigFor('sam@example.com'), action: 'weekly' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true, done: 'Done. You’ll get one brief every Tuesday.' });
    expect(db.saves).toEqual([{ id: 'u1', change: { change: { frequency: 'weekly' } } }]);
  });

  it('refuses a link that wasn’t signed for that address', async () => {
    const res = await post({ email: 'sam@example.com', sig: sigFor('someone@else.com'), action: 'pause14' });
    expect(res.status).toBe(403);
    expect(db.saves).toEqual([]);
  });

  it('refuses a button we don’t send', async () => {
    const res = await post({ email: 'sam@example.com', sig: sigFor('sam@example.com'), action: 'delete' });
    expect(res.status).toBe(400);
    expect(db.saves).toEqual([]);
  });

  it('won’t restart an unsubscribed reader from an old email', async () => {
    const res = await post({ email: 'gone@example.com', sig: sigFor('gone@example.com'), action: 'stay' });
    expect(res.status).toBe(409);
    expect(db.saves).toEqual([]);
  });
});

describe('POST /api/preferences with settings', () => {
  it('asks a reader who isn’t signed in to sign in, even with a valid email link', async () => {
    const res = await post({ email: 'sam@example.com', sig: sigFor('sam@example.com'), name: 'Priya' });
    expect(res.status).toBe(401);
    expect(db.saves).toEqual([]);
  });

  it('saves the signed-in reader’s changes and shows the result', async () => {
    db.signedIn = 'u1';
    const res = await post({ name: 'Samuel', change: { length: 'deep' } });
    expect(res.status).toBe(200);
    expect(db.saves).toEqual([{ id: 'u1', change: { name: 'Samuel', change: { length: 'deep' } } }]);
    expect((await res.json()).reader.email).toBe('sam@example.com');
  });
});
