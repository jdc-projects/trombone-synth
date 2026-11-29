import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { melodyListSchema } from '@trombone-synth/contracts';
import type { paths } from '@trombone-synth/contracts/openapi';
import { parseMelody } from '@trombone-synth/performance';
import createClient from 'openapi-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.ts';

describe('Melodies contract', () => {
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

  it('serves GET /api/v1/melodies as documented', async () => {
    const { data, response } = await client.GET('/api/v1/melodies');

    expect(response.status).toBe(200);
    expect(melodyListSchema.parse(data).melodies).not.toHaveLength(0);
  });

  it('serves a readable MIDI file for every listed melody', async () => {
    const { data } = await client.GET('/api/v1/melodies');

    for (const { id, durationSeconds } of melodyListSchema.parse(data).melodies) {
      const { data: midi, response } = await client.GET('/api/v1/melodies/{id}/midi', {
        params: { path: { id } },
        parseAs: 'arrayBuffer',
      });

      expect(response.status).toBe(200);
      expect(parseMelody(new Uint8Array(midi ?? [])).duration).toBeCloseTo(durationSeconds, 1);
    }
  });
});
