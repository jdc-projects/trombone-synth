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
});
