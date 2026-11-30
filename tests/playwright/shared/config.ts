import { defineConfig, devices } from '@playwright/test';

const baseURL = `http://localhost:${process.env['PROXY_PORT'] ?? '8080'}`;

/** A suite that runs against the built stack, behind the local proxy. */
export function suite(
  testDir: string,
  stackArgs: string,
  readyPath: string,
  options: { setup?: string; env?: Record<string, string> } = {},
) {
  return defineConfig({
    testDir,
    outputDir: `test-results/${testDir}`,
    forbidOnly: Boolean(process.env['CI']),
    retries: 0,
    reporter: process.env['CI'] ? 'line' : 'list',
    use: { baseURL, trace: 'retain-on-failure' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: {
      command: [options.setup, `node ../../scripts/src/stack.ts start ${stackArgs}`]
        .filter(Boolean)
        .join(' && '),
      env: options.env ?? {},
      url: `${baseURL}${readyPath}`,
      reuseExistingServer: false,
      stdout: process.env['CI'] ? 'pipe' : 'ignore',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 30_000 },
    },
  });
}
