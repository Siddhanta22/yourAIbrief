import { prisma } from '@/core/prisma';
import { LIMITS, limiter, type Verdict } from '@/core/rateLimit';
import { SignInCodes, normalizeEmail, type CodeStore } from '@/core/signInCode';

// Sign-in codes live in NextAuth's VerificationToken table: `token` holds the
// code's hash, `identifier` the address.
const prismaCodeStore: CodeStore = {
  async replace(identifier, hash, expires) {
    await prisma.$transaction([
      prisma.verificationToken.deleteMany({ where: { identifier } }),
      prisma.verificationToken.create({ data: { identifier, token: hash, expires } }),
    ]);
  },
  async take(hash) {
    const rows = await prisma.verificationToken.findMany({ where: { token: hash } });
    if (rows.length === 0) return null;
    // Only the request that actually deletes it gets to use it.
    const { count } = await prisma.verificationToken.deleteMany({ where: { token: hash } });
    return count > 0 ? { identifier: rows[0].identifier, expires: rows[0].expires } : null;
  },
  async clear(identifier) {
    await prisma.verificationToken.deleteMany({ where: { identifier } });
  },
};

export function signInCodes(): SignInCodes {
  return new SignInCodes(prismaCodeStore, limiter());
}

// Every code email counts against the address and the caller's IP, whether
// or not the address has an account, so the limit itself reveals nothing.
export async function allowCodeEmail(email: string, ip: string): Promise<Verdict> {
  const byIp = await limiter().hit(LIMITS.codeEmailsPerIp, ip);
  const byAddress = await limiter().hit(LIMITS.codeEmailsPerAddress, normalizeEmail(email));
  if (byIp.ok && byAddress.ok) return { ok: true };
  return { ok: false, retryAfterSec: Math.max(byIp.ok ? 0 : byIp.retryAfterSec, byAddress.ok ? 0 : byAddress.retryAfterSec) };
}
