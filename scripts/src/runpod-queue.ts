/** The Runpod queue API, which runs jobs on a serverless endpoint, as the app calls it. */
import type { InferenceRequest } from '@trombone-synth/contracts';

import { RunpodError } from './runpod.ts';

const QUEUE_API = 'https://api.runpod.ai/v2';

export interface QueueJob {
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT';
  output?: { audioFlacBase64?: string; modelVersion?: string; error?: string };
  error?: string;
}

export interface RunpodQueue {
  /** Starts a job, dropped if it has not finished within `ttlMs`: its id. */
  run(endpoint: string, input: InferenceRequest, ttlMs: number): Promise<string>;
  status(endpoint: string, job: string): Promise<QueueJob>;
  /** How many jobs are queued or running. */
  jobs(endpoint: string): Promise<number>;
}

export function runpodQueue(key: string, fetcher: typeof fetch = fetch): RunpodQueue {
  async function call<T>(endpoint: string, path: string, body?: unknown): Promise<T> {
    const response = await fetcher(`${QUEUE_API}/${encodeURIComponent(endpoint)}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new RunpodError(response.status, response.statusText);
    return (await response.json()) as T;
  }

  return {
    async run(endpoint, input, ttlMs) {
      const policy = { executionTimeout: 120_000, ttl: ttlMs };
      return (await call<{ id: string }>(endpoint, '/run', { input, policy })).id;
    },
    status: (endpoint, job) => call(endpoint, `/status/${encodeURIComponent(job)}`),
    async jobs(endpoint) {
      const { jobs } = await call<{ jobs: { inQueue: number; inProgress: number } }>(
        endpoint,
        '/health',
      );
      return jobs.inQueue + jobs.inProgress;
    },
  };
}
