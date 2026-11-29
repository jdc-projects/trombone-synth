/**
 * Check a deployment through the edge: closed without credentials, working with them.
 *
 *   SMOKE_URL=https://... BASIC_AUTH_USERNAME=... BASIC_AUTH_PASSWORD=... smoke.ts
 */

export interface Target {
  baseUrl: string;
  username: string;
  password: string;
}

interface Check {
  path: string;
  authorised: boolean;
  expect: number;
}

const checks: Check[] = [
  { path: '/', authorised: false, expect: 401 },
  { path: '/api/v1/health', authorised: false, expect: 401 },
  { path: '/', authorised: true, expect: 200 },
  { path: '/api/v1/health', authorised: true, expect: 200 },
  { path: '/api/v1/voices', authorised: true, expect: 200 },
  // Metrics are for the cluster only.
  { path: '/metrics', authorised: true, expect: 404 },
];

/** Run the checks, returning one message per failure. */
export async function smoke(
  { baseUrl, username, password }: Target,
  only: (check: Check) => boolean = () => true,
): Promise<string[]> {
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  const results = await Promise.all(
    checks.filter(only).map(async ({ path, authorised, expect }) => {
      const label = `${path} ${authorised ? 'with' : 'without'} credentials`;
      try {
        const { status } = await fetch(new URL(path, baseUrl), {
          headers: authorised ? { authorization } : {},
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        });
        return status === expect
          ? []
          : [`${label}: expected ${String(expect)}, got ${String(status)}`];
      } catch (error) {
        return [`${label}: ${String(error)}`];
      }
    }),
  );
  return results.flat();
}

/**
 * A new route can take a moment to be picked up by the edge, so the working routes are retried.
 * Refused requests are sent only once: repeated 401s look like a brute-force attack to the edge.
 */
export async function smokeUntilPassing(
  target: Target,
  attempts: number,
  delayMs: number,
): Promise<string[]> {
  const authorised = (check: Check) => check.authorised;
  let failures = await smoke(target, authorised);
  for (let attempt = 1; attempt < attempts && failures.length > 0; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    failures = await smoke(target, authorised);
  }
  return [...failures, ...(await smoke(target, (check) => !check.authorised))];
}

if (import.meta.main) {
  const { SMOKE_URL, BASIC_AUTH_USERNAME, BASIC_AUTH_PASSWORD } = process.env;
  if (!SMOKE_URL || !BASIC_AUTH_USERNAME || !BASIC_AUTH_PASSWORD) {
    throw new Error('Set SMOKE_URL, BASIC_AUTH_USERNAME and BASIC_AUTH_PASSWORD.');
  }
  const failures = await smokeUntilPassing(
    { baseUrl: SMOKE_URL, username: BASIC_AUTH_USERNAME, password: BASIC_AUTH_PASSWORD },
    12,
    5000,
  );
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log(`Deployment at ${SMOKE_URL} passed ${String(checks.length)} checks.`);
}
