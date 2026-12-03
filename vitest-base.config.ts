import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    maxWorkers: 3,
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: { reportOnFailure: true }
  }
});
