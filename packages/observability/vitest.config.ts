import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests run against the source of workspace packages, so no build is needed.
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: {
    // A mutation run that fails leaves its sandbox, a copy of these tests, behind.
    exclude: [...configDefaults.exclude, '.stryker-tmp/**'],
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts', 'src/start.ts'],
      thresholds: { 100: true },
    },
  },
});
