import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import base from './vitest.config.ts';

// The sampled trombone's tests synthesize audio, too slowly to run beside every other package's
// mutation run; sampled.ts is not mutated, so they would only add time.
export default mergeConfig(
  base,
  defineConfig({
    test: { exclude: [...configDefaults.exclude, '.stryker-tmp/**', 'src/sampled.test.ts'] },
  }),
);
