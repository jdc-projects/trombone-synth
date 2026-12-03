import { defineConfig } from 'vitest/config';

const project = (name: string, include: string[], globalSetup: string[] = []) => ({
  extends: true as const,
  test: { name, include, globalSetup },
});

export default defineConfig({
  // Tests run against the source of workspace packages, so no build is needed.
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    projects: [
      project('unit', ['src/**/*.test.ts']),
      // Against the local stack's Valkey, RustFS and Postgres, which the setup starts in Docker.
      project('integration', ['test/**/*.integration.test.ts'], ['test/support/backends.setup.ts']),
      project('contract', ['test/**/*.contract.test.ts']),
    ],
  },
});
