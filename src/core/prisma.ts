import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const url = process.env.DATABASE_URL;
const isLocal = !!url && /@(localhost|127\.0\.0\.1)[:/]/.test(url);

function createClient() {
  const adapter = new PrismaPg({
    connectionString: url,
    // Prisma 5 encrypted the Supabase connection without verifying its certificate;
    // node-pg would connect unencrypted unless told to, so keep that behaviour.
    ssl: isLocal ? false : { rejectUnauthorized: false },
    // Prisma 5 gave up after 5s; node-pg would wait forever.
    connectionTimeoutMillis: 5_000,
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
