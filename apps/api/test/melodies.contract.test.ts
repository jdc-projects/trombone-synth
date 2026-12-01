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

  it('serves the real recording of each test tune in each of my voices', async () => {
    const { data } = await client.GET('/api/v1/melodies');
    const melodies = melodyListSchema.parse(data).melodies;
    const tests = melodies.filter(({ group }) => group === 'test');

    expect(tests.map(({ recordings }) => recordings)).toEqual([
      ['open', 'cup', 'harmon'],
      ['open', 'cup', 'harmon'],
    ]);
    expect(melodies.filter(({ recordings }) => recordings.length > 0)).toEqual(tests);
    for (const { id, recordings } of tests) {
      for (const voice of recordings) {
        const { data: flac, response } = await client.GET(
          '/api/v1/melodies/{id}/recordings/{voice}',
          {
            params: { path: { id, voice } },
            parseAs: 'arrayBuffer',
          },
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('audio/flac');
        expect(
          Buffer.from(flac ?? new ArrayBuffer(0))
            .subarray(0, 4)
            .toString(),
        ).toBe('fLaC');
      }
    }
  });

  it.each([
    ['ode-to-joy', 'open'],
    ['low-tide', 'professional'],
    ['no-such-tune', 'open'],
    ['low-tide', 'tuba'],
  ])('answers 404 for a recording of %s in %s', async (id, voice) => {
    const { response, error } = await client.GET('/api/v1/melodies/{id}/recordings/{voice}', {
      // An unknown voice is sent as given, to check the API refuses it.
      params: { path: { id, voice: voice as 'open' } },
    });

    expect(response.status).toBe(404);
    expect(error).toMatchObject({ message: 'No such recording' });
  });
});
