import { defineConfig } from 'vitest/config';

// Browser end-to-end tests against built packages. Run `pnpm build` first (`pnpm e2e` does).
export default defineConfig({
  test: {
    include: ['e2e/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
