import { describe, expect, it } from 'vitest';

import { MetricsService } from './metrics.service.ts';

describe('MetricsService', () => {
  it('records requests by method, route and status', async () => {
    const service = new MetricsService();

    service.observeRequest({ method: 'GET', route: '/api/v1/voices', status: 200 }, 0.25);

    const text = await service.registry.metrics();
    const labels = 'method="GET",route="/api/v1/voices",status="200"';
    expect(text).toContain(`http_request_duration_seconds_count{${labels}} 1`);
    expect(text).toContain(`http_request_duration_seconds_sum{${labels}} 0.25`);
    expect(text).toContain('process_cpu_seconds_total');
  });

  it('reports the endpoint workers, asking at most once a minute', async () => {
    const service = new MetricsService();
    let asked = 0;
    let now = 0;
    service.watchEndpoint(
      () => {
        asked += 1;
        return Promise.resolve({ workers: { idle: 1, running: 2 }, jobs: { inQueue: 3 } });
      },
      () => now,
    );

    const text = await service.registry.metrics();
    expect(text).toContain('runpod_endpoint_workers{state="idle"} 1');
    expect(text).toContain('runpod_endpoint_workers{state="running"} 2');
    expect(text).toContain('runpod_endpoint_jobs{state="inQueue"} 3');
    await service.registry.metrics();
    expect(asked).toBe(1);
    now = 60_000;
    await service.registry.metrics();
    expect(asked).toBe(2);
  });

  it('reports no workers when the endpoint cannot be read', async () => {
    const service = new MetricsService();
    service.watchEndpoint(() => Promise.reject(new Error('down')));

    expect(await service.registry.metrics()).not.toContain('runpod_endpoint_workers{');
  });

  it('reports whether the database answers', async () => {
    const service = new MetricsService();
    let up = true;
    service.watchDatabase(() => up);

    expect(await service.registry.metrics()).toContain('database_up 1');
    up = false;
    expect(await service.registry.metrics()).toContain('database_up 0');
  });

  it('records renders, refusals and their timings', async () => {
    const service = new MetricsService();
    const events = service.renderEvents();
    events.started('professional');
    events.cached('professional');
    events.coldStart('professional');
    events.refused('rate');
    events.unrecorded?.();
    events.finished('professional', 'completed', {
      status: 'COMPLETED',
      delayTime: 30_000,
      executionTime: 2500,
    });

    const text = await service.registry.metrics();
    expect(text).toContain('renders_total{voice="professional",outcome="completed"} 1');
    expect(text).toContain('renders_total{voice="professional",outcome="cached"} 1');
    expect(text).toContain('renders_refused_total{reason="rate"} 1');
    expect(text).toContain('render_index_failures_total 1');
    expect(text).toContain('render_cold_starts_total{voice="professional"} 1');
    expect(text).toContain('render_queue_seconds_sum{voice="professional"} 30');
    expect(text).toContain('render_inference_seconds_sum{voice="professional"} 2.5');
  });
});
