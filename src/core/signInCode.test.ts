import { describe, it, expect } from 'vitest';
import { SignInCodes, type CodeStore } from './signInCode';
import { Limiter, memoryStore, type CounterStore } from './rateLimit';

// The VerificationToken table, in memory.
function fakeTokens(): CodeStore {
  const rows = new Map<string, { identifier: string; expires: Date }>();
  return {
    async replace(identifier, hash, expires) {
      for (const [k, r] of rows) if (r.identifier === identifier) rows.delete(k);
      rows.set(hash, { identifier, expires });
    },
    async take(hash) {
      const r = rows.get(hash) ?? null;
      rows.delete(hash);
      return r;
    },
    async clear(identifier) {
      for (const [k, r] of rows) if (r.identifier === identifier) rows.delete(k);
    },
  };
}

// Redis is a network hop away: every call takes a moment, so calls interleave.
function overTheNetwork(store: CounterStore): CounterStore {
  const hop = () => new Promise((r) => setTimeout(r, 1));
  return {
    incr: async (k, w) => (await hop(), store.incr(k, w)),
    del: async (k) => (await hop(), store.del(k)),
  };
}

// Where the reader signs in from, and somewhere else.
const HOME = '198.51.100.4';
const ELSEWHERE = '203.0.113.9';

function setup() {
  let now = Date.parse('2026-12-08T12:00:00Z');
  const clock = () => now;
  const codes = new SignInCodes(fakeTokens(), new Limiter(overTheNetwork(memoryStore(clock))), clock);
  return { codes, advance: (ms: number) => (now += ms) };
}

describe('sign-in codes', () => {
  it('lets the address in once with the code it was sent', async () => {
    const { codes } = setup();
    const code = await codes.issue('ada@example.com');
    expect(code).toMatch(/^\d{6}$/);
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('ok');
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('wrong');
  });

  it('refuses a code after its 10 minutes are up', async () => {
    const { codes, advance } = setup();
    const code = await codes.issue('ada@example.com');
    advance(10 * 60 * 1000);
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('wrong');
  });

  it('refuses another address’s code', async () => {
    const { codes } = setup();
    const code = await codes.issue('ada@example.com');
    expect(await codes.redeem('eve@example.com', code, HOME)).toBe('wrong');
  });

  it('keeps only the newest code for an address', async () => {
    const { codes } = setup();
    const first = await codes.issue('ada@example.com');
    const second = await codes.issue('ada@example.com');
    if (first !== second) expect(await codes.redeem('ada@example.com', first, HOME)).toBe('wrong');
    expect(await codes.redeem('ada@example.com', second, HOME)).toBe('ok');
  });

  it('accepts the code typed with spaces or a different-case address', async () => {
    const { codes } = setup();
    const code = await codes.issue('Ada@Example.com');
    expect(await codes.redeem(' ada@example.COM ', `${code.slice(0, 3)} ${code.slice(3)}`, HOME)).toBe('ok');
  });

  it('kills the code after 5 wrong tries', async () => {
    const { codes } = setup();
    const code = await codes.issue('ada@example.com');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect(await codes.redeem('ada@example.com', wrong, HOME)).toBe('wrong');
    expect(await codes.redeem('ada@example.com', wrong, HOME)).toBe('locked');
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('locked');
  });

  it('gives a new code a fresh 5 tries', async () => {
    const { codes } = setup();
    await codes.issue('ada@example.com');
    for (let i = 0; i < 5; i++) await codes.redeem('ada@example.com', 'nope00', HOME);
    const code = await codes.issue('ada@example.com');
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('ok');
  });

  it('locks the address from that IP for the hour after 10 wrong tries, whatever new codes it gets', async () => {
    const { codes, advance } = setup();
    for (let round = 0; round < 2; round++) {
      await codes.issue('ada@example.com');
      for (let i = 0; i < 5; i++) await codes.redeem('ada@example.com', '999999x', HOME);
    }
    const code = await codes.issue('ada@example.com');
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('locked');
    advance(60 * 60 * 1000);
    const later = await codes.issue('ada@example.com');
    expect(await codes.redeem('ada@example.com', later, HOME)).toBe('ok');
  });

  it('doesn’t lock the reader out because someone elsewhere guessed wrong', async () => {
    const { codes } = setup();
    for (let round = 0; round < 2; round++) {
      await codes.issue('ada@example.com');
      for (let i = 0; i < 5; i++) await codes.redeem('ada@example.com', '999999', ELSEWHERE);
    }
    const code = await codes.issue('ada@example.com');
    expect(await codes.redeem('ada@example.com', '999999', ELSEWHERE)).toBe('locked');
    expect(await codes.redeem('ada@example.com', code, HOME)).toBe('ok');
  });

  it('counts guesses sent all at once, so a burst of 50 can’t hide the right one past the 5 tries', async () => {
    const { codes } = setup();
    const code = await codes.issue('ada@example.com');
    const guesses = Array.from({ length: 49 }, (_, i) => String(i).padStart(6, '0')).filter((c) => c !== code);
    const results = await Promise.all([...guesses, code].map((c) => codes.redeem('ada@example.com', c, HOME)));
    expect(results.at(-1)).not.toBe('ok');
  });
});
