import { describe, expect, it } from 'vitest';

import { MetricsService } from '../metrics/metrics.service.ts';
import { SpendService } from './spend.service.ts';

const NOW = Date.parse('2026-11-30T10:00:00Z');

function pod(name: string, deadlineSeconds: number, status = 'RUNNING') {
  return { name, status, createdAt: '', env: { TROMBONE_DEADLINE: String(deadlineSeconds) } };
}

function setup(options: { key?: string; balance?: number; fail?: string[] } = {}) {
  let calls = 0;
  let now = NOW;
  const fetcher = ((url: string) => {
    calls += 1;
    const path = new URL(url).pathname;
    if (options.fail?.includes(path)) return Promise.resolve(new Response(null, { status: 403 }));
    const body =
      path === '/v2/billing/balance'
        ? { balanceAmount: options.balance ?? 187.25 }
        : {
            pods: [
              pod('trombone-synth-train-professional', NOW / 1000 + 600),
              pod('trombone-synth-train-mine-smoke', NOW / 1000 - 60),
              pod('trombone-synth-train-mine', NOW / 1000 - 60, 'TERMINATED'),
              pod('someone-else', NOW / 1000 - 60),
            ],
          };
    return Promise.resolve(Response.json(body));
  }) as typeof fetch;
  const metrics = new MetricsService();
  const service = new SpendService(
    metrics,
    'key' in options ? options.key : 'runtime-key',
    fetcher,
    () => now,
  );
  return {
    service,
    metrics,
    calls: () => calls,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('SpendService', () => {
  it('reports the balance and the project training pods', async () => {
    const { metrics } = setup();
    const text = await metrics.registry.metrics();

    expect(text).toContain('runpod_balance_usd{provider="runpod"} 187.25');
    expect(text).toContain('runpod_training_pods{provider="runpod"} 2');
    expect(text).toContain('runpod_training_pods_overdue{provider="runpod"} 1');
  });

  it('asks Runpod at most once a minute', async () => {
    const { service, calls, advance } = setup();
    await service.spend();
    await service.spend();
    expect(calls()).toBe(2);

    advance(60_000);
    await service.spend();
    expect(calls()).toBe(4);
  });

  it('reports what it could read when Runpod refuses part of it', async () => {
    const { metrics } = setup({ fail: ['/v2/pods'] });
    const text = await metrics.registry.metrics();

    expect(text).toContain('runpod_balance_usd{provider="runpod"} 187.25');
    expect(text).not.toMatch(/^runpod_training_pods{/m);
  });

  it('leaves out an answer of the wrong shape and still serves the scrape', async () => {
    const fetcher = (() => Promise.resolve(Response.json({ unexpected: true }))) as typeof fetch;
    const metrics = new MetricsService();
    new SpendService(metrics, 'key', fetcher, () => NOW);
    const text = await metrics.registry.metrics();

    expect(text).toContain('process_cpu_seconds_total');
    expect(text).not.toMatch(/^runpod_/m);
  });

  it('reports nothing without a key', async () => {
    const { service, metrics, calls } = setup({ key: undefined });

    expect(await service.spend()).toEqual({});
    expect(await metrics.registry.metrics()).not.toMatch(/^runpod_balance_usd{/m);
    expect(calls()).toBe(0);
  });
});
