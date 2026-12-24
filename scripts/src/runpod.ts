/**
 * The few Runpod REST API v2 calls the project makes. Shapes are from
 * https://api.runpod.io/v2/openapi.json; only the fields used are typed.
 */

const RUNPOD_API = 'https://api.runpod.io';

export interface Pod {
  id: string;
  name: string;
  status: 'PROVISIONING' | 'STARTING' | 'RUNNING' | 'EXITED' | 'ERROR' | 'TERMINATED';
  /** Hourly compute rate in USD. */
  cost: number;
  createdAt: string;
  env?: Record<string, string>;
  gpu?: { id: string; count: number };
}

export interface CreatePod {
  name: string;
  image: string;
  gpu: { id: string; count: 1; minCudaVersion: string };
  cloud: 'SECURE';
  disk: number;
  /** Host-local volume: survives a container restart, goes with the pod. */
  mounts: { persistent: { size: number; path: string } };
  env: Record<string, string>;
  entrypoint: string[];
  cmd: string[];
}

/** A serverless worker; `isStale` marks one still on an older version of its endpoint. */
export interface Worker {
  id: string;
  image: string;
  isStale: boolean;
  status: string;
  /** Seconds it has been running; null or absent for a worker that is scaled down. */
  uptimeSeconds?: number | null;
}

interface Secret {
  id: string;
  name: string;
}

/** The placeholder Runpod replaces with the secret's value when a pod boots. */
export function secretReference(name: string): string {
  return `{{ RUNPOD_SECRET_${name} }}`;
}

export class RunpodError extends Error {
  readonly status: number;

  constructor(status: number, detail: string) {
    super(`Runpod answered ${status.toString()}: ${detail}`);
    this.status = status;
  }
}

export interface Runpod {
  balance(): Promise<number>;
  pods(): Promise<Pod[]>;
  pod(id: string): Promise<Pod | undefined>;
  createPod(body: CreatePod): Promise<Pod>;
  terminate(id: string): Promise<void>;
  /** Stores `value` under `name`, creating or rotating the secret. */
  putSecret(name: string, value: string): Promise<void>;
  /** The live workers of a serverless endpoint. */
  workers(endpoint: string): Promise<Worker[]>;
}

/** A client for `key`; `fetcher` is injectable so tests can fake the API. */
export function runpod(key: string, fetcher: typeof fetch = fetch): Runpod {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    const response = await fetcher(`${RUNPOD_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok && response.status !== 404) {
      // Problem details carry a `detail`; never echo the request, which may hold secrets.
      const problem = (await response.json().catch(() => ({}))) as { detail?: unknown };
      const detail = typeof problem.detail === 'string' ? problem.detail : response.statusText;
      throw new RunpodError(response.status, detail);
    }
    return response;
  }

  return {
    async balance() {
      const response = await call('GET', '/v2/billing/balance');
      return ((await response.json()) as { balanceAmount: number }).balanceAmount;
    },
    async pods() {
      const found: Pod[] = [];
      let cursor: string | undefined;
      do {
        const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
        const response = await call('GET', `/v2/pods${query}`);
        const page = (await response.json()) as {
          pods: Pod[];
          pagination?: { nextCursor?: string | null };
        };
        found.push(...page.pods);
        cursor = page.pagination?.nextCursor ?? undefined;
      } while (cursor);
      return found;
    },
    async pod(id) {
      const response = await call('GET', `/v2/pods/${encodeURIComponent(id)}`);
      return response.status === 404 ? undefined : ((await response.json()) as Pod);
    },
    async createPod(body) {
      const response = await call('POST', '/v2/pods', body);
      if (response.status !== 201)
        throw new RunpodError(response.status, 'the pod was not created');
      return (await response.json()) as Pod;
    },
    async terminate(id) {
      // 404: already gone, which is what was wanted.
      await call('DELETE', `/v2/pods/${encodeURIComponent(id)}`);
    },
    async putSecret(name, value) {
      const response = await call('GET', '/v2/account/secrets');
      const { secrets } = (await response.json()) as { secrets: Secret[] };
      const existing = secrets.find((secret) => secret.name === name);
      await (existing
        ? call('PATCH', `/v2/account/secrets/${encodeURIComponent(existing.id)}`, { value })
        : call('POST', '/v2/account/secrets', { name, value }));
    },
    async workers(endpoint) {
      const response = await call('GET', `/v2/serverless/${encodeURIComponent(endpoint)}/workers`);
      if (response.status === 404) throw new RunpodError(404, `no endpoint ${endpoint}`);
      return ((await response.json()) as { workers: Worker[] }).workers;
    },
  };
}
