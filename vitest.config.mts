import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Run in UTC like Vercel, so code that leans on the machine's timezone fails here too.
  test: { include: ['src/**/*.test.ts'], env: { TZ: 'UTC' } },
});
