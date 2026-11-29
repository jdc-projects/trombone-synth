import { defineConfig } from 'vitest/config';

// Stryker runs in a sandbox copy of this package only, so contract tests (which read
// files from other packages) are left out.
export default defineConfig({
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: { include: ['src/**/*.test.ts', 'test/**/*.integration.test.ts'] },
});
