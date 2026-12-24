import { traceContext } from '@trombone-synth/observability';
import { describe, expect, it, vi } from 'vitest';

import { endpoint, EndpointError } from './endpoint.client.ts';

vi.mock(import('@trombone-synth/observability'), () => ({ traceContext: vi.fn() }));

interface Call {
  method: string;
  path: string;
  body?: unknown;
  auth: string | null;
}

function fake(routes: Record<string, [number, unknown?]>) {
  const calls: Call[] = [];
  const fetcher = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path: url.pathname,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      auth: new Headers(init?.headers).get('Authorization'),
    });
    const [status, body] = routes[`${method} ${url.pathname}`] ?? [500];
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
    );
  };
  return { fetcher, calls };
}

const INPUT = {
  version: 1 as const,
  voice: 'professional' as const,
  f0Hz: [220],
  loudnessDb: [-30],
};

describe('endpoint', () => {
  it('runs a job with the key and a time limit', async () => {
    const { fetcher, calls } = fake({ 'POST /v2/e/run': [200, { id: 'j1', status: 'IN_QUEUE' }] });

    expect(await endpoint('https://api.runpod.ai/v2/e', 'key', fetcher).run(INPUT)).toBe('j1');
    expect(calls[0]).toMatchObject({
      auth: 'Bearer key',
      body: { input: INPUT, policy: { executionTimeout: 120_000 } },
    });
  });

  it('hands the job the trace it is part of', async () => {
    const trace = { sentryTrace: `${'a'.repeat(32)}-${'b'.repeat(16)}-1` };
    vi.mocked(traceContext).mockReturnValueOnce(trace);
    const { fetcher, calls } = fake({ 'POST /v2/e/run': [200, { id: 'j1', status: 'IN_QUEUE' }] });

    await endpoint('https://api.runpod.ai/v2/e', 'key', fetcher).run(INPUT);
    expect(calls[0]?.body).toMatchObject({ input: { ...INPUT, trace } });
  });

  it('asks the status with GET, as Runpod takes it', async () => {
    const { fetcher, calls } = fake({ 'GET /v2/e/status/j1': [200, { status: 'IN_PROGRESS' }] });

    expect(await endpoint('https://api.runpod.ai/v2/e', 'key', fetcher).status('j1')).toEqual({
      status: 'IN_PROGRESS',
    });
    expect(calls).toHaveLength(1);
  });

  it('falls back to POST for the SDK’s local server, which needs no key', async () => {
    const { fetcher, calls } = fake({
      'GET /status/j1': [405],
      'POST /status/j1': [200, { status: 'COMPLETED', output: {} }],
    });

    expect((await endpoint('http://localhost:3002', undefined, fetcher).status('j1'))?.status).toBe(
      'COMPLETED',
    );
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
    expect(calls[0]?.auth).toBeNull();
  });

  it('reports a job Runpod no longer has as missing', async () => {
    const { fetcher } = fake({ 'GET /status/j1': [404] });

    expect(await endpoint('http://x', 'k', fetcher).status('j1')).toBeUndefined();
  });

  it('treats the local server, which has no health route, as warm', async () => {
    const { fetcher } = fake({ 'GET /health': [404] });

    expect(await endpoint('http://x', undefined, fetcher).health()).toEqual({
      workers: { ready: 1 },
    });
  });

  it('reads the endpoint’s workers', async () => {
    const { fetcher } = fake({ 'GET /health': [200, { workers: { idle: 0, running: 1 } }] });

    expect((await endpoint('http://x', 'k', fetcher).health()).workers.running).toBe(1);
  });

  it('cancels a job', async () => {
    const { fetcher, calls } = fake({ 'POST /cancel/j1': [200, {}] });
    await endpoint('http://x', 'k', fetcher).cancel('j1');

    expect(calls[0]?.path).toBe('/cancel/j1');
  });

  it('reaches another endpoint with the same key', async () => {
    const { fetcher, calls } = fake({ 'GET /v2/old/status/j1': [200, { status: 'COMPLETED' }] });
    const old = endpoint('https://api.runpod.ai/v2/new', 'key', fetcher).at(
      'https://api.runpod.ai/v2/old',
    );

    expect(old.url).toBe('https://api.runpod.ai/v2/old');
    expect((await old.status('j1'))?.status).toBe('COMPLETED');
    expect(calls[0]).toMatchObject({ path: '/v2/old/status/j1', auth: 'Bearer key' });
  });

  it('never takes the key to another host', () => {
    const { fetcher, calls } = fake({});
    const own = endpoint('https://api.runpod.ai/v2/e', 'key', fetcher);

    for (const url of ['https://example.com/v2/e', 'http://api.runpod.ai/v2/e']) {
      expect(() => own.at(url)).toThrow(EndpointError);
    }
    expect(calls).toHaveLength(0);
  });

  it('fails clearly when Runpod refuses', async () => {
    const { fetcher } = fake({ 'POST /run': [401] });

    await expect(endpoint('http://x', 'k', fetcher).run(INPUT)).rejects.toThrow(
      new EndpointError('run answered 401'),
    );
  });
});
