/**
 * Check a deployment through the edge: closed without credentials, working with them, reaching its
 * database, and, when the professional model is deployed, rendering a new tune end to end.
 *
 *   SMOKE_URL=https://... BASIC_AUTH_USERNAME=... BASIC_AUTH_PASSWORD=... smoke.ts
 */
import { randomInt } from 'node:crypto';

import type { RenderJob } from '@trombone-synth/contracts';
import { midiFile, note, TICKS_PER_BEAT } from '@trombone-synth/performance/writing';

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

/**
 * The API reports the database it reaches; a new pod reads it within a few seconds of starting, so
 * the check is retried.
 */
export async function smokeDatabase(
  { baseUrl, username, password }: Target,
  attempts: number,
  delayMs: number,
): Promise<string[]> {
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  let state = 'unknown';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    state = await fetch(new URL('/api/v1/health', baseUrl), {
      headers: { authorization },
      signal: AbortSignal.timeout(10_000),
    })
      .then((response) => response.json() as Promise<{ database?: string }>)
      .then(({ database }) => database ?? 'not reported', String);
    if (state === 'up') return [];
  }
  return [`database: expected up, got ${state}`];
}

interface Fetched {
  status: number;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

type Call = (path: string, init?: RequestInit) => Promise<Fetched>;

async function read<T>(call: Call, path: string): Promise<T> {
  return (await (await call(path)).json()) as T;
}

/**
 * Four random notes, about two seconds. Renders are kept for good, so a tune the app has met before
 * would come from storage and say nothing about the worker.
 */
export function newTune(): Uint8Array {
  let at = 0;
  const notes = Array.from({ length: 4 }, () => {
    const length = randomInt(TICKS_PER_BEAT / 2, TICKS_PER_BEAT * 1.5);
    const events = note(at, length, randomInt(50, 66));
    at += length;
    return events;
  });
  return midiFile([notes.flat()]);
}

/** What is wrong with a finished render, if anything. */
async function checkFinished(call: Call, id: string, deployed: string, modelVersion?: string) {
  if (modelVersion !== deployed) {
    return [`render: made by ${modelVersion ?? 'an unknown model'}, not ${deployed}`];
  }
  const audio = await call(`/api/v1/renders/${id}/audio`);
  const head = Buffer.from(await audio.arrayBuffer())
    .subarray(0, 4)
    .toString();
  return audio.status === 200 && head === 'fLaC' ? [] : ['render: the audio is not FLAC'];
}

/**
 * Renders a new tune in the professional voice and fetches its audio, allowing for a cold start,
 * and checks the worker rendered it with the model the API reports, so a deploy that left the old
 * model running fails. Skipped while that voice has no deployed model. One render costs a fraction
 * of a cent.
 */
export async function smokeRender(
  { baseUrl, username, password }: Target,
  options: {
    pollMs?: number;
    attempts?: number;
    fetcher?: (url: URL, init?: RequestInit) => Promise<Fetched>;
  } = {},
): Promise<string[]> {
  // Fourteen minutes: the API gives up on a job within thirteen, so its own answer comes first.
  const { pollMs = 5000, attempts = 168, fetcher = fetch } = options;
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  const call: Call = (path, init = {}) =>
    fetcher(new URL(path, baseUrl), {
      ...init,
      headers: { authorization, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
  const { voices } = await read<{ voices: { id: string; modelVersion: string | null }[] }>(
    call,
    '/api/v1/voices',
  );
  const deployed = voices.find(({ id }) => id === 'professional')?.modelVersion;
  if (!deployed) return [];
  const started = await call('/api/v1/renders', {
    method: 'POST',
    body: JSON.stringify({
      voice: 'professional',
      midiBase64: Buffer.from(newTune()).toString('base64'),
    }),
  });
  if (started.status !== 202) return [`render: expected 202, got ${String(started.status)}`];
  const { job } = (await started.json()) as { job: Pick<RenderJob, 'id' | 'status'> };
  if (job.status === 'completed') return ['render: came from storage, not the worker'];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const progress = await read<{ status: string; error?: string; modelVersion?: string }>(
      call,
      `/api/v1/renders/${job.id}`,
    );
    if (progress.status === 'failed')
      return [`render: failed: ${progress.error ?? 'no reason given'}`];
    if (progress.status === 'completed') {
      return checkFinished(call, job.id, deployed, progress.modelVersion);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return ['render: never finished'];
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
  failures.push(
    ...(await smokeDatabase(
      { baseUrl: SMOKE_URL, username: BASIC_AUTH_USERNAME, password: BASIC_AUTH_PASSWORD },
      12,
      5000,
    )),
    ...(await smokeRender({
      baseUrl: SMOKE_URL,
      username: BASIC_AUTH_USERNAME,
      password: BASIC_AUTH_PASSWORD,
    })),
  );
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log(`Deployment at ${SMOKE_URL} passed ${String(checks.length)} checks.`);
}
