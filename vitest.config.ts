import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/worker/**/*.test.ts', 'tests/ingesta/**/*.test.mjs'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
