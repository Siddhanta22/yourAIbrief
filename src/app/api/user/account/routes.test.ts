import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Who is signed in, how many codes we'll still send, and what the account
// actions answer: all in memory. The actions themselves are tested in
// src/core/accountActions.test.ts; these tests cover who may call them and
// what the reader is told.
const world = vi.hoisted(() => ({
  signedIn: null as { id: string; email: string } | null,
  limited: false,
  answers: {} as Record<string, string>,
  calls: [] as unknown[][],
}));

vi.mock('@/core/session', () => ({ signedInReader: async () => world.signedIn }));
vi.mock('@/core/verificationToken', () => ({
  allowCodeEmail: async () => (world.limited ? { ok: false, retryAfterSec: 600 } : { ok: true }),
}));
vi.mock('@/core/accountStore', () => ({
  accountActions: () =>
    new Proxy(
      {},
      {
        get: (_, name: string) =>
          async (...args: unknown[]) => {
            world.calls.push([name, ...args]);
            return world.answers[name];
          },
      }
    ),
}));

import { POST as emailPOST } from './email/route';
import { POST as deletePOST } from './delete/route';

beforeEach(() => {
  world.signedIn = { id: 'u1', email: 'sam@example.com' };
  world.limited = false;
  world.answers = {};
  world.calls = [];
});

const call = (route: (r: NextRequest) => Promise<Response>, body: unknown) =>
  route(new NextRequest('https://brief.example/api/user/account', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }));

describe('changing email', () => {
  it('needs the reader signed in', async () => {
    world.signedIn = null;
    const res = await call(emailPOST, { step: 'start', newEmail: 'new@example.com' });
    expect(res.status).toBe(401);
    expect(world.calls).toEqual([]);
  });

  it('sends the first code to the current address', async () => {
    world.answers.startEmailChange = 'sent';
    const res = await call(emailPOST, { step: 'start', newEmail: 'new@example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, sentTo: 'sam@example.com' });
    expect(world.calls[0]).toEqual(['startEmailChange', world.signedIn, 'new@example.com']);
  });

  it('says plainly when the new address is already a reader’s', async () => {
    world.answers.startEmailChange = 'taken';
    const res = await call(emailPOST, { step: 'start', newEmail: 'taken@example.com' });
    expect(res.status).toBe(409);
    expect((await res.json()).message).toBe('That address already gets the brief. Use a different one.');
  });

  it('stops sending codes after too many', async () => {
    world.limited = true;
    const res = await call(emailPOST, { step: 'start', newEmail: 'new@example.com' });
    expect(res.status).toBe(429);
    expect(world.calls).toEqual([]);
  });

  it('sends the second code to the new address once the first is right', async () => {
    world.answers.confirmCurrentEmail = 'sent';
    const res = await call(emailPOST, { step: 'current', newEmail: 'new@example.com', code: '123456' });
    expect(await res.json()).toEqual({ success: true, sentTo: 'new@example.com' });
  });

  it('tells the reader a code is wrong, and when to wait', async () => {
    world.answers.confirmCurrentEmail = 'wrong';
    let res = await call(emailPOST, { step: 'current', newEmail: 'new@example.com', code: '000000' });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('That code isn’t right. Check the email and try again.');

    world.answers.confirmNewEmail = 'locked';
    res = await call(emailPOST, { step: 'new', newEmail: 'new@example.com', code: '000000' });
    expect(res.status).toBe(429);
  });

  it('moves the brief once the new address’s code is right', async () => {
    world.answers.confirmNewEmail = 'changed';
    const res = await call(emailPOST, { step: 'new', newEmail: 'new@example.com', code: '654321' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, email: 'new@example.com' });
  });
});

describe('deleting the account', () => {
  it('needs the reader signed in', async () => {
    world.signedIn = null;
    expect((await call(deletePOST, { step: 'start' })).status).toBe(401);
    expect(world.calls).toEqual([]);
  });

  it('sends a code first, then erases with the right one', async () => {
    world.answers.startDelete = 'sent';
    expect(await (await call(deletePOST, { step: 'start' })).json()).toEqual({ success: true, sentTo: 'sam@example.com' });

    world.answers.confirmDelete = 'deleted';
    const res = await call(deletePOST, { step: 'confirm', code: '123456' });
    expect(res.status).toBe(200);
    expect(world.calls[1]).toEqual(['confirmDelete', world.signedIn, '123456', expect.any(String)]);
  });

  it('keeps the account when the code is wrong', async () => {
    world.answers.confirmDelete = 'wrong';
    expect((await call(deletePOST, { step: 'confirm', code: '000000' })).status).toBe(400);
  });
});
