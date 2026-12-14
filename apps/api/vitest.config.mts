import { defineConfig } from 'vitest/config';
import { testTimeouts } from '../../vitest.timeouts.mjs';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    ...testTimeouts({ testTimeout: 15_000, hookTimeout: 20_000 }),
  },
});
