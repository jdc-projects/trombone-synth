import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests run against the source of workspace packages, so no build is needed.
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts'],
      thresholds: { 100: true },
    },
  },
});
