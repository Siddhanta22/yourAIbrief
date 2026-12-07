import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  // Run in UTC like Vercel, so code that leans on the machine's timezone fails here too.
  test: { include: ['src/**/*.test.ts'], env: { TZ: 'UTC' } },
});
