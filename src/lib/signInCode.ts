import crypto from 'crypto';
import { LIMITS, type Limiter } from './rateLimit';

// Six-digit, single-use codes for signing in and confirming a signup. Only a
// hash is stored, so a database leak gives nothing away.

export const CODE_TTL_MS = 10 * 60 * 1000;

export interface CodeStore {
  // Stores a new code for the address, dropping any it had.
  replace(identifier: string, hash: string, expires: Date): Promise<void>;
  // Finds and deletes the code with this hash.
  take(hash: string): Promise<{ identifier: string; expires: Date } | null>;
  clear(identifier: string): Promise<void>;
}

export type Redeemed = 'ok' | 'wrong' | 'locked';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hash(identifier: string, code: string): string {
  return crypto.createHash('sha256').update(`${identifier}:${code}`).digest('hex');
}

export class SignInCodes {
  constructor(
    private store: CodeStore,
    private limiter: Limiter,
    private now: () => number = Date.now
  ) {}

  async issue(email: string): Promise<string> {
    const identifier = normalizeEmail(email);
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.store.replace(identifier, hash(identifier, code), new Date(this.now() + CODE_TTL_MS));
    await this.limiter.clear(LIMITS.wrongCodesPerCode, identifier); // a new code gets fresh tries
    return code;
  }

  // `ip` is where the try comes from: the hourly lock is per address and IP,
  // so wrong guesses from elsewhere can't lock the reader out.
  async redeem(email: string, code: string, ip: string): Promise<Redeemed> {
    const identifier = normalizeEmail(email);
    const { wrongCodesPerCode: perCode, wrongCodesPerAddressAndIp: perAddress } = LIMITS;
    // Every try counts before the code is checked, right or wrong. A locked
    // IP is turned away first, so it neither uses up nor kills the code.
    const fromHere = (await this.limiter.tally(perAddress, `${identifier}|${ip}`)).count;
    if (fromHere > perAddress.max) return 'locked';
    const onCode = (await this.limiter.tally(perCode, identifier)).count;
    if (onCode > perCode.max) {
      await this.store.clear(identifier); // dead: ask for a new one
      return 'locked';
    }

    const digits = code.replace(/\D/g, '');
    const row = digits.length === 6 ? await this.store.take(hash(identifier, digits)) : null;
    if (row && row.identifier === identifier && row.expires.getTime() > this.now()) return 'ok';

    if (onCode >= perCode.max) {
      await this.store.clear(identifier);
      return 'locked';
    }
    return fromHere >= perAddress.max ? 'locked' : 'wrong';
  }
}
