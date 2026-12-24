import { describe, expect, it } from 'vitest';

import { runpod, RunpodError, secretReference } from './runpod.ts';

interface Call {
  method: string;
  url: string;
  body?: unknown;
  auth: string | null;
}

/** A fetch that answers from `routes` (`METHOD path` to status and body) and records calls. */
function fake(routes: Record<string, [number, unknown?]>): {
  fetcher: typeof fetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetcher = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    calls.push({
      method,
      url: url.pathname + url.search,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      auth: headers.get('Authorization'),
    });
    const [status, body] = routes[`${method} ${url.pathname}${url.search}`] ?? [
      500,
      { detail: 'unexpected' },
    ];
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
    );
  };
  return { fetcher, calls };
}

describe('runpod', () => {
  it('reads the balance with the key', async () => {
    const { fetcher, calls } = fake({ 'GET /v2/billing/balance': [200, { balanceAmount: 199.5 }] });

    expect(await runpod('key', fetcher).balance()).toBe(199.5);
    expect(calls[0]?.auth).toBe('Bearer key');
  });

  it('follows every page of pods', async () => {
    const { fetcher } = fake({
      'GET /v2/pods': [
        200,
        { pods: [{ id: 'a' }], pagination: { nextCursor: 'n 1', hasNextPage: true } },
      ],
      'GET /v2/pods?cursor=n%201': [200, { pods: [{ id: 'b' }], pagination: { nextCursor: null } }],
    });

    expect((await runpod('key', fetcher).pods()).map((pod) => pod.id)).toEqual(['a', 'b']);
  });

  it('treats a missing pod as gone', async () => {
    const { fetcher } = fake({ 'GET /v2/pods/x': [404], 'DELETE /v2/pods/x': [404] });
    const client = runpod('key', fetcher);

    expect(await client.pod('x')).toBeUndefined();
    await expect(client.terminate('x')).resolves.toBeUndefined();
  });

  it('reports Runpod problems with their status and detail', async () => {
    const { fetcher } = fake({ 'POST /v2/pods': [400, { detail: 'no capacity' }] });
    const error = await runpod('key', fetcher)
      .createPod({} as never)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RunpodError);
    expect((error as RunpodError).status).toBe(400);
    expect((error as RunpodError).message).toBe('Runpod answered 400: no capacity');
  });

  it('refuses a queued pod instead of waiting for capacity', async () => {
    const { fetcher } = fake({ 'POST /v2/pods': [202, {}] });

    await expect(runpod('key', fetcher).createPod({} as never)).rejects.toThrow(/202/);
  });

  it('creates a secret that does not exist and rotates one that does', async () => {
    const { fetcher, calls } = fake({
      'GET /v2/account/secrets': [200, { secrets: [{ id: 's1', name: 'old' }] }],
      'POST /v2/account/secrets': [201, {}],
      'PATCH /v2/account/secrets/s1': [200, {}],
    });
    const client = runpod('key', fetcher);
    await client.putSecret('new', 'v1');
    await client.putSecret('old', 'v2');

    expect(calls.filter((call) => call.method !== 'GET')).toMatchObject([
      { method: 'POST', body: { name: 'new', value: 'v1' } },
      { method: 'PATCH', url: '/v2/account/secrets/s1', body: { value: 'v2' } },
    ]);
  });

  it('lists every page of endpoints', async () => {
    const [a, b] = ['a', 'b'].map((id) => ({ id, name: id, workers: { min: 0, max: 2 } }));
    const { fetcher } = fake({
      'GET /v2/serverless': [200, { endpoints: [a], pagination: { nextCursor: 'n' } }],
      'GET /v2/serverless?cursor=n': [200, { endpoints: [b], pagination: {} }],
    });

    expect(await runpod('key', fetcher).endpoints()).toEqual([a, b]);
  });

  it('does not take a listing it cannot read for an empty one', async () => {
    const { fetcher } = fake({ 'GET /v2/pods': [404, {}], 'GET /v2/serverless': [200, {}] });
    const client = runpod('key', fetcher);

    await expect(client.pods()).rejects.toThrow('Runpod answered 404: no pods in the listing');
    await expect(client.endpoints()).rejects.toThrow('no endpoints in the listing');
  });

  it('stops an endpoint by allowing it no workers', async () => {
    const { fetcher, calls } = fake({ 'PATCH /v2/serverless/e%201': [200, {}] });
    await runpod('key', fetcher).stopEndpoint('e 1');

    expect(calls[0]?.body).toEqual({ workers: { max: 0 } });
  });

  it('refers to a secret by the placeholder Runpod replaces', () => {
    expect(secretReference('a-b')).toBe('{{ RUNPOD_SECRET_a-b }}');
  });
});
