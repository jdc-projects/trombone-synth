import { describe, expect, it } from 'vitest';

import { runpodQueue } from './runpod-queue.ts';

const INPUT = { version: 1 as const, voice: 'open' as const, f0Hz: [220], loudnessDb: [-30] };

/** A fetch that gives every call the same answer, and records them. */
function fake(status: number, body: unknown) {
  const calls: { method: string | undefined; url: string; body: unknown; auth: string | null }[] =
    [];
  const fetcher = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      method: init?.method,
      url: input instanceof Request ? input.url : input.toString(),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      auth: new Headers(init?.headers).get('Authorization'),
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { fetcher, calls };
}

describe('runpodQueue', () => {
  it('starts a job with the key and its time limits', async () => {
    const { fetcher, calls } = fake(200, { id: 'j1' });

    expect(await runpodQueue('key', fetcher).run('e', INPUT, 5000)).toBe('j1');
    expect(calls).toEqual([
      {
        method: 'POST',
        url: 'https://api.runpod.ai/v2/e/run',
        body: { input: INPUT, policy: { executionTimeout: 120_000, ttl: 5000 } },
        auth: 'Bearer key',
      },
    ]);
  });

  it('asks after a job', async () => {
    const { fetcher, calls } = fake(200, { status: 'IN_QUEUE' });

    expect(await runpodQueue('key', fetcher).status('e', 'j/1')).toEqual({ status: 'IN_QUEUE' });
    expect(calls[0]).toMatchObject({
      method: 'GET',
      url: 'https://api.runpod.ai/v2/e/status/j%2F1',
    });
  });

  it('counts the jobs queued and running', async () => {
    const { fetcher } = fake(200, { jobs: { inQueue: 2, inProgress: 1, completed: 9 } });

    expect(await runpodQueue('key', fetcher).jobs('e')).toBe(3);
  });

  it('reports a refusal', async () => {
    const { fetcher } = fake(401, {});

    await expect(runpodQueue('key', fetcher).jobs('e')).rejects.toMatchObject({ status: 401 });
  });
});
