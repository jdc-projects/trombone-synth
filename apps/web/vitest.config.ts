import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['trombone-source'] },
  ssr: { resolve: { conditions: ['trombone-source'] } },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
