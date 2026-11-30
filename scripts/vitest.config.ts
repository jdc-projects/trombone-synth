import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests run against the source of workspace packages, as the scripts themselves do.
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
});
