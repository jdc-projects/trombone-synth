import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { renderSchema, VARIANTS, VOICES } from '@trombone-synth/contracts';
import type { paths } from '@trombone-synth/contracts/openapi';
import createClient from 'openapi-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.ts';

describe('Renders contract', () => {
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

  it.each(VOICES.map(({ id }) => id))(
    'serves POST /api/v1/renders as documented for the %s voice',
    async (voice) => {
      const { data, response } = await client.POST('/api/v1/renders', {
        body: { voice, melody: 'slide-showcase' },
      });

      expect(response.status).toBe(200);
      const { curves } = renderSchema.parse(data);
      expect(curves.loudnessDb).toHaveLength(curves.f0Hz.length);
    },
  );

  it.each(VARIANTS.map(({ id }) => id))('accepts the %s variant', async (variant) => {
    const { response } = await client.POST('/api/v1/renders', {
      body: { voice: 'professional', variant, melody: 'slide-showcase' },
    });

    expect(response.status).toBe(200);
  });

  it('rejects a variant it does not offer', async () => {
    const { response } = await client.POST('/api/v1/renders', {
      // @ts-expect-error -- the second seed is trained only for the evaluation.
      body: { voice: 'professional', variant: 'second-seed', melody: 'slide-showcase' },
    });

    expect(response.status).toBe(400);
  });

  it('documents refusals', async () => {
    const { error, response } = await client.POST('/api/v1/renders', {
      body: { voice: 'open', midiBase64: 'bm90IG1pZGk=' },
    });

    expect(response.status).toBe(422);
    expect(error).toMatchObject({ statusCode: 422 });
  });
});
