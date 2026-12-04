import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { errorSchema } from '@trombone-synth/contracts';
import type { paths } from '@trombone-synth/contracts/openapi';
import createClient from 'openapi-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.ts';

// Without a pool or a database the test is off: these check the routes and their refusals are as
// documented. test/listening.integration.test.ts plays the test itself.
describe('Listening test contract', () => {
  let app: NestFastifyApplication;
  let client: ReturnType<typeof createClient<paths>>;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    client = createClient<paths>({ baseUrl: await app.getUrl() });
  });
  afterAll(async () => {
    await app.close();
  });

  it('documents that voting is unavailable', async () => {
    const pair = await client.POST('/api/v1/listening/pairs', { body: {} });
    const results = await client.GET('/api/v1/listening/results');

    expect(pair.response.status).toBe(503);
    expect(errorSchema.parse(pair.error)).toMatchObject({ statusCode: 503 });
    expect(results.response.status).toBe(503);
  });

  it('documents a vote', async () => {
    const { error, response } = await client.POST('/api/v1/listening/votes', {
      body: { pair: 'a'.repeat(32), pick: 'b' },
    });

    expect(response.status).toBe(503);
    expect(error).toMatchObject({ statusCode: 503 });
  });

  it('refuses a vote for neither clip', async () => {
    const { response } = await client.POST('/api/v1/listening/votes', {
      // @ts-expect-error -- a vote is for A or B.
      body: { pair: 'a'.repeat(32), pick: 'neither' },
    });

    expect(response.status).toBe(400);
  });

  it('answers 404 for an unknown clip', async () => {
    const { response } = await client.GET('/api/v1/listening/clips/{id}', {
      params: { path: { id: '0123456789abcdef' } },
      parseAs: 'blob',
    });

    expect(response.status).toBe(404);
  });
});
