import { Redis } from '@upstash/redis';

// Fixed-window counters for limiting email sends and guesses. Backed by
// Upstash Redis in production; with no Redis configured, or Redis down,
// everything is allowed (fail open) so a Redis outage never blocks sign-in.

export interface Limit {
  name: string;
  max: number;
  windowSec: number;
}

export interface Count {
  count: number;
  ttlSec: number;
}

export interface CounterStore {
  incr(key: string, windowSec: number): Promise<Count>;
  get(key: string): Promise<Count>;
  del(key: string): Promise<void>;
}

export type Verdict = { ok: true } | { ok: false; retryAfterSec: number };

export class Limiter {
  constructor(private store: CounterStore | null) {}

  private key(limit: Limit, id: string) {
    return `rl:${limit.name}:${id}`;
  }

  // Counts one more event and says whether it was within the limit.
  async hit(limit: Limit, id: string): Promise<Verdict> {
    if (!this.store) return { ok: true };
    try {
      const { count, ttlSec } = await this.store.incr(this.key(limit, id), limit.windowSec);
      return count <= limit.max ? { ok: true } : { ok: false, retryAfterSec: ttlSec };
    } catch (error) {
      console.error(`[rateLimit] ${limit.name} failed open:`, error);
      return { ok: true };
    }
  }

  // Whether the limit is already used up, without counting anything.
  async used(limit: Limit, id: string): Promise<boolean> {
    if (!this.store) return false;
    try {
      return (await this.store.get(this.key(limit, id))).count >= limit.max;
    } catch (error) {
      console.error(`[rateLimit] ${limit.name} failed open:`, error);
      return false;
    }
  }

  async clear(limit: Limit, id: string): Promise<void> {
    if (!this.store) return;
    try {
      await this.store.del(this.key(limit, id));
    } catch (error) {
      console.error(`[rateLimit] ${limit.name} clear failed:`, error);
    }
  }
}

export function memoryStore(now: () => number = Date.now): CounterStore {
  const counts = new Map<string, { count: number; resetAt: number }>();
  const live = (key: string) => {
    const c = counts.get(key);
    if (c && c.resetAt <= now()) {
      counts.delete(key);
      return undefined;
    }
    return c;
  };
  const view = (c: { count: number; resetAt: number } | undefined): Count =>
    c ? { count: c.count, ttlSec: Math.ceil((c.resetAt - now()) / 1000) } : { count: 0, ttlSec: 0 };
  return {
    async incr(key, windowSec) {
      const c = live(key) ?? { count: 0, resetAt: now() + windowSec * 1000 };
      c.count += 1;
      counts.set(key, c);
      return view(c);
    },
    async get(key) {
      return view(live(key));
    },
    async del(key) {
      counts.delete(key);
    },
  };
}

export function redisStore(redis: Redis): CounterStore {
  return {
    async incr(key, windowSec) {
      const p = redis.pipeline();
      p.incr(key);
      p.expire(key, windowSec, 'NX'); // the window starts at the first event
      p.ttl(key);
      const [count, , ttl] = await p.exec<[number, number, number]>();
      return { count, ttlSec: ttl > 0 ? ttl : windowSec };
    },
    async get(key) {
      const p = redis.pipeline();
      p.get<number>(key);
      p.ttl(key);
      const [count, ttl] = await p.exec<[number | null, number]>();
      return { count: Number(count ?? 0), ttlSec: Math.max(ttl, 0) };
    },
    async del(key) {
      await redis.del(key);
    },
  };
}

// The limits, per industry practice for one-time codes and contact forms.
export const LIMITS = {
  codeEmailsPerAddress: { name: 'code-email-addr', max: 3, windowSec: 15 * 60 },
  codeEmailsPerIp: { name: 'code-email-ip', max: 30, windowSec: 60 * 60 },
  wrongCodesPerCode: { name: 'wrong-code', max: 5, windowSec: 10 * 60 },
  wrongCodesPerAddress: { name: 'wrong-code-addr', max: 10, windowSec: 60 * 60 },
  contactPerIp: { name: 'contact-ip', max: 5, windowSec: 60 * 60 },
} satisfies Record<string, Limit>;

let shared: Limiter | undefined;

// The app's limiter: Redis when UPSTASH_REDIS_REST_URL and _TOKEN are set.
export function limiter(): Limiter {
  if (!shared) {
    const configured = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!configured) console.warn('[rateLimit] Upstash Redis not configured: limits are off');
    shared = new Limiter(configured ? redisStore(Redis.fromEnv()) : null);
  }
  return shared;
}

// The caller's IP as Vercel reports it.
export function clientIp(headers: Headers): string {
  return headers.get('x-real-ip') || headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
}

// "Try again in 12 minutes."
export function retryText(retryAfterSec: number): string {
  const min = Math.ceil(retryAfterSec / 60);
  return min <= 1 ? 'Try again in a minute.' : `Try again in ${min} minutes.`;
}
