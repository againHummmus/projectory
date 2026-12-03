import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Tests that read git and disk take 1-2 s here and can pass 5 s on a busy machine or a CI runner.
    testTimeout: 20000,
  },
});
