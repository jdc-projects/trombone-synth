import { defineConfig } from 'vitest/config';

const project = (name: string, include: string[]) => ({
  extends: true as const,
  test: { name, include },
});

export default defineConfig({
  // Tests run against the source of workspace packages, so no build is needed.
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    projects: [
      project('unit', ['src/**/*.test.ts']),
      project('integration', ['test/**/*.integration.test.ts']),
      project('contract', ['test/**/*.contract.test.ts']),
    ],
  },
});
