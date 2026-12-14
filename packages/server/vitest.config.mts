import { defineConfig } from 'vitest/config';
import { testTimeouts } from '../../vitest.timeouts.mjs';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Pre-push runs every package's suite at once; under that load these handler tests pass
    // alone but ran past the old 15 s / 20 s ceilings.
    ...testTimeouts({ testTimeout: 30_000, hookTimeout: 40_000 }),
  },
});
