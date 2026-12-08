// Prisma 7 no longer reads .env by itself.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  // The CLI (db push) needs the direct connection, not the pooler. Optional so
  // `prisma generate` works where no database is configured (CI).
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
