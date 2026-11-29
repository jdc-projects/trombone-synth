import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.ts';

describe('API', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const get = (url: string) => app.inject({ method: 'GET', url });

  it('reports health under the versioned prefix', async () => {
    const response = await get('/api/v1/health');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('does not serve unversioned routes', async () => {
    expect((await get('/api/health')).statusCode).toBe(404);
  });

  it('serves Prometheus metrics outside the routed prefix', async () => {
    const response = await get('/metrics');

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('process_cpu_seconds_total');
  });
});
