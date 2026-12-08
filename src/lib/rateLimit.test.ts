import { describe, it, expect } from 'vitest';
import { Limiter, memoryStore } from './rateLimit';

const limit = { name: 'test', max: 3, windowSec: 60 };

describe('Limiter', () => {
  it('allows up to the limit, then blocks with the time left in the window', async () => {
    let now = 0;
    const limiter = new Limiter(memoryStore(() => now));
    for (let i = 0; i < 3; i++) expect((await limiter.hit(limit, 'a@x.com')).ok).toBe(true);
    now = 20_000;
    expect(await limiter.hit(limit, 'a@x.com')).toEqual({ ok: false, retryAfterSec: 40 });
  });

  it('starts counting again once the window is over', async () => {
    let now = 0;
    const limiter = new Limiter(memoryStore(() => now));
    for (let i = 0; i < 4; i++) await limiter.hit(limit, 'a@x.com');
    now = 60_000;
    expect((await limiter.hit(limit, 'a@x.com')).ok).toBe(true);
  });

  it('counts each id separately', async () => {
    const limiter = new Limiter(memoryStore());
    for (let i = 0; i < 4; i++) await limiter.hit(limit, 'a@x.com');
    expect((await limiter.hit(limit, 'b@x.com')).ok).toBe(true);
  });

  it('allows everything when no Redis is configured', async () => {
    const limiter = new Limiter(null);
    for (let i = 0; i < 10; i++) expect((await limiter.hit(limit, 'a@x.com')).ok).toBe(true);
  });

  it('allows everything when Redis fails', async () => {
    const broken = { incr: async () => { throw new Error('down'); }, get: async () => { throw new Error('down'); }, del: async () => { throw new Error('down'); } };
    const limiter = new Limiter(broken);
    for (let i = 0; i < 10; i++) expect((await limiter.hit(limit, 'a@x.com')).ok).toBe(true);
  });
});
