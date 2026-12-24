import type { InferenceRequest } from '@trombone-synth/contracts';
import { traceContext } from '@trombone-synth/observability';

/** A job's state as the Runpod queue reports it. */
export interface EndpointJob {
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT';
  output?: { audioFlacBase64?: string; sampleRate?: number; modelVersion?: string; error?: string };
  error?: string;
  /** Milliseconds queued, and running, as Runpod measures them. */
  delayTime?: number;
  executionTime?: number;
}

export interface EndpointHealth {
  workers: Partial<Record<'idle' | 'initializing' | 'ready' | 'running' | 'throttled', number>>;
  jobs?: Partial<Record<'inQueue' | 'inProgress' | 'completed' | 'failed' | 'retried', number>>;
}

export interface Endpoint {
  /** Where it is: `https://api.runpod.ai/v2/<endpoint>`. */
  readonly url: string;
  /** The endpoint at `url`, called with the same key; throws unless it is on the same host. */
  at(url: string): Endpoint;
  run(input: InferenceRequest): Promise<string>;
  status(id: string): Promise<EndpointJob | undefined>;
  health(): Promise<EndpointHealth>;
  cancel(id: string): Promise<void>;
}

export class EndpointError extends Error {}

/** A job may wait in the queue through a cold start, but never run longer than the endpoint's own limit. */
const POLICY = { executionTimeout: 120_000, ttl: 15 * 60_000 };

/**
 * The Runpod queue API at `base` (`https://api.runpod.ai/v2/<endpoint>`), or the SDK's local
 * server, which takes `status` as POST and has no `health`.
 */
export function endpoint(base: string, key: string | undefined, fetcher: typeof fetch): Endpoint {
  // The local server renders while it answers a status request, which a 60 s melody can make slow.
  async function call(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs = 30_000,
  ): Promise<Response> {
    return fetcher(`${base}${path}`, {
      method,
      headers: {
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async function json<T>(response: Response, what: string): Promise<T> {
    if (!response.ok) throw new EndpointError(`${what} answered ${response.status.toString()}`);
    return (await response.json()) as T;
  }

  return {
    url: base,
    at(url) {
      // The URL comes from a stored job, which must not be able to send the key elsewhere.
      if (new URL(url).origin !== new URL(base).origin) {
        throw new EndpointError('A job names an endpoint on another host');
      }
      return endpoint(url, key, fetcher);
    },
    async run(input) {
      // The worker's span joins the request's trace; the render's key is taken without it.
      const trace = traceContext();
      const answer = await json<{ id: string }>(
        await call('POST', '/run', { input: trace ? { ...input, trace } : input, policy: POLICY }),
        'run',
      );
      return answer.id;
    },
    async status(id) {
      const path = `/status/${encodeURIComponent(id)}`;
      let response = await call('GET', path);
      if (response.status === 405) response = await call('POST', path, undefined, 150_000);
      if (response.status === 404) return undefined;
      return json<EndpointJob>(response, 'status');
    },
    async health() {
      const response = await call('GET', '/health');
      // The local server has no health route; it is always warm.
      if (response.status === 404) return { workers: { ready: 1 } };
      return json<EndpointHealth>(response, 'health');
    },
    async cancel(id) {
      await call('POST', `/cancel/${encodeURIComponent(id)}`);
    },
  };
}
