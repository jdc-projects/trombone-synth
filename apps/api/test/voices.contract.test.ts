import { readFile } from 'node:fs/promises';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { voiceListSchema } from '@trombone-synth/contracts';
import type { paths } from '@trombone-synth/contracts/openapi';
import createClient from 'openapi-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createOpenApiDocument } from '../src/app.ts';
import { createTestApp } from './create-test-app.ts';

describe('API contract', () => {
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

  it('matches the committed OpenAPI document (run `npm run generate:openapi`)', async () => {
    const committed = await readFile(
      new URL('../../../packages/contracts/generated/openapi.json', import.meta.url),
      'utf8',
    );

    expect(JSON.parse(JSON.stringify(createOpenApiDocument(app)))).toEqual(JSON.parse(committed));
  });

  it('serves GET /api/v1/voices as documented', async () => {
    const { data, response } = await client.GET('/api/v1/voices');

    expect(response.status).toBe(200);
    expect(voiceListSchema.parse(data).voices).not.toHaveLength(0);
  });
});
