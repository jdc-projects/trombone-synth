import { defineConfig } from 'vitest/config';

// Stryker runs in a sandbox copy of this package only, so contract tests and the listening pool's
// tests (which read files from other packages) are left out, as are the integration tests that
// need the local stack's Valkey, RustFS and Postgres (test/support/backends.ts).
export default defineConfig({
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.integration.test.ts'],
    exclude: [
      'src/listening/build.test.ts',
      'src/listening/pool.test.ts',
      'test/database.integration.test.ts',
      'test/kept-renders.integration.test.ts',
      'test/listening.integration.test.ts',
      'test/pool-store.integration.test.ts',
      'test/render-jobs.integration.test.ts',
      'test/render-state.integration.test.ts',
      'test/render-store.integration.test.ts',
    ],
  },
});
