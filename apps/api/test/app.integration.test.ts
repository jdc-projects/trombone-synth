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
    expect(response.json()).toEqual({ status: 'ok', database: 'none' });
  });

  it('serves library MIDI files privately cached', async () => {
    const response = await get('/api/v1/melodies/b-flat-major-scale/midi');

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('audio/midi');
    expect(response.headers['cache-control']).toBe('private, max-age=3600');
    expect(response.rawPayload.subarray(0, 4).toString()).toBe('MThd');
  });

  it.each(['nothing-here', '..%2F..%2Fpackage.json', 'constructor'])(
    'answers 404 for the unknown melody %s',
    async (id) => {
      const response = await get(`/api/v1/melodies/${id}/midi`);

      expect(response.statusCode).toBe(404);
      expect(response.headers['content-type']).toContain('application/json');
    },
  );

  it('does not serve unversioned routes', async () => {
    expect((await get('/api/health')).statusCode).toBe(404);
  });

  it('counts requests by route, leaving out probes and scrapes', async () => {
    await get('/api/v1/voices');
    await get('/api/v1/health');
    await get('/api/v1/nothing-here');

    const { body } = await get('/metrics');

    expect(body).toContain('route="/api/v1/voices",status="200"');
    expect(body).toContain('route="unmatched",status="404"');
    expect(body).not.toContain('route="/api/v1/health"');
    expect(body).not.toContain('nothing-here');
  });

  it('serves Prometheus metrics outside the routed prefix', async () => {
    const response = await get('/metrics');

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('process_cpu_seconds_total');
  });
});
