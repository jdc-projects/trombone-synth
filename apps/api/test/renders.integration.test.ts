import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { MAX_UPLOAD_BYTES } from '@trombone-synth/contracts';
import { midiFile, note, TICKS_PER_BEAT as BEAT } from '@trombone-synth/performance/writing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './create-test-app.ts';

const midi = Buffer.from(midiFile([note(0, BEAT, 60)])).toString('base64');

describe('POST /api/v1/renders', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const post = (payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/v1/renders', payload: payload as object });

  it('answers with curves for a library melody', async () => {
    const response = await post({ voice: 'cup', melody: 'legato-phrase' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ curves: { frameRate: 250 }, notesMoved: 0 });
  });

  it('answers with curves for an upload', async () => {
    const response = await post({ voice: 'professional', midiBase64: midi });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ curves: { f0Hz: number[] } }>().curves.f0Hz[0]).toBe(261.63);
  });

  it.each([
    ['an unknown voice', { voice: 'tuba', melody: 'legato-phrase' }],
    ['no melody', { voice: 'open' }],
    ['both a melody and an upload', { voice: 'open', melody: 'legato-phrase', midiBase64: midi }],
    ['an upload that is not base64', { voice: 'open', midiBase64: 'not base64!' }],
    ['an empty upload', { voice: 'open', midiBase64: '' }],
    ['a malformed melody id', { voice: 'open', melody: '../package.json' }],
  ])('refuses %s with 400', async (_, body) => {
    const response = await post(body);

    expect(response.statusCode).toBe(400);
  });

  it('refuses an upload over 256 KiB with 400, saying why', async () => {
    const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1).toString('base64');
    const response = await post({ voice: 'open', midiBase64: big });

    expect(response.statusCode).toBe(400);
    expect(JSON.stringify(response.json())).toContain('at most 256 KiB');
  });

  it('refuses a file that is not MIDI with 422', async () => {
    const response = await post({ voice: 'open', midiBase64: 'bm90IG1pZGk=' });

    expect(response.statusCode).toBe(422);
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('answers 404 for a melody not in the library, without echoing it', async () => {
    const response = await post({ voice: 'open', melody: 'nothing-here' });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('nothing-here');
  });
});
