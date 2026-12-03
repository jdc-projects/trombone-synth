import { defineConfig } from 'vitest/config';

// Stryker runs in a sandbox copy of this package only, so contract tests (which read
// files from other packages) are left out, as are the integration tests that need the local
// stack's Valkey, RustFS and Postgres (test/support/backends.ts).
export default defineConfig({
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.integration.test.ts'],
    exclude: [
      'test/database.integration.test.ts',
      'test/render-jobs.integration.test.ts',
      'test/render-state.integration.test.ts',
      'test/render-store.integration.test.ts',
    ],
  },
});
