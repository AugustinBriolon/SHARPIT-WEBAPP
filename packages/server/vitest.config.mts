import { defineConfig } from 'vitest/config';
import { testTimeouts } from '../../vitest.timeouts.mjs';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Pre-push runs every package's suite at once; under that load these handler tests pass
    // alone but ran past the old 15 s / 20 s ceilings.
    // The sweeps of the week engine write thousands of weeks: the same commit took them 18 s on one
    // GitHub runner and 37 s on another (2026-12-27), so the ceiling leaves room for the slow one.
    ...testTimeouts({ testTimeout: 60_000, hookTimeout: 40_000 }),
  },
});
