import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@kadrum/sdk/materials': fileURLToPath(new URL('./packages/sdk/src/materials.ts', import.meta.url)),
      '@kadrum/sdk': src('sdk'),
      '@kadrum/host': src('host'),
      '@kadrum/cli': src('cli'),
      '@kadrum/sessions': src('sessions'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'conformance/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/fixtures/**'],
  },
});
