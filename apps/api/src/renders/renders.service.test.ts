import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { RenderRequest } from '@trombone-synth/contracts';
import { midiFile, note, TICKS_PER_BEAT as BEAT } from '@trombone-synth/performance/writing';
import { beforeAll, describe, expect, it } from 'vitest';

import { MelodiesService } from '../melodies/melodies.service.ts';
import { MetricsService } from '../metrics/metrics.service.ts';
import { VoicesService } from '../voices/voices.service.ts';
import type { Endpoint } from './endpoint.client.ts';
import { RenderJobs } from './render-jobs.ts';
import { RendersService } from './renders.service.ts';

// At the default 120 bpm a beat lasts half a second.
const upload = (...events: Parameters<typeof midiFile>[0][number]): RenderRequest => ({
  voice: 'professional',
  midiBase64: Buffer.from(midiFile([events])).toString('base64'),
});

/** A models folder with the professional model deployed, as `npm run models` lays it out. */
function deployed(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'models-'));
  mkdirSync(path.join(folder, 'professional'));
  writeFileSync(
    path.join(folder, 'professional/run.json'),
    JSON.stringify({ releaseTag: 'model-professional-1', model: 'professional' }),
  );
  return folder;
}

const endpoint: Endpoint = {
  run: () => Promise.resolve('job-1'),
  status: () => Promise.resolve({ status: 'COMPLETED', output: { audioFlacBase64: 'ZkxhQw==' } }),
  health: () => Promise.resolve({ workers: { idle: 1 } }),
  cancel: () => Promise.resolve(),
};

describe('RendersService', () => {
  // No recordings: renders never use them.
  const melodies = new MelodiesService('/nowhere');
  const metrics = new MetricsService();
  const service = new RendersService(melodies, new VoicesService('/nowhere'), null, metrics);
  beforeAll(() => melodies.onModuleInit());

  it('makes curves for a library melody, at the frame rate, of equal length', async () => {
    const { curves, notesMoved, notesClamped, job } = await service.render(
      { voice: 'professional', melody: 'slide-showcase' },
      'client',
    );

    expect(curves.frameRate).toBe(250);
    expect(curves.f0Hz.length).toBeGreaterThan(14 * 250);
    expect(curves.loudnessDb).toHaveLength(curves.f0Hz.length);
    expect([notesMoved, notesClamped]).toEqual([0, 0]);
    expect(job).toBeNull();
  });

  it('makes curves for an upload, reporting the notes moved into range', async () => {
    const render = await service.render(
      upload(...note(0, BEAT, 96), ...note(BEAT, BEAT, 60)),
      'client',
    );

    expect(render.curves.f0Hz[60]).toBe(523.25);
    expect([render.notesMoved, render.notesClamped]).toEqual([1, 0]);
    expect(await metrics.registry.metrics()).toContain('notes_moved_total{voice="professional"}');
  });

  it('fits the range of the voice asked for', async () => {
    const request = upload(...note(0, BEAT, 74));

    expect((await service.render(request, 'client')).notesMoved).toBe(0);
    expect((await service.render({ ...request, voice: 'open' }, 'client')).notesMoved).toBe(1);
  });

  it('answers 404 for a melody not in the library', async () => {
    await expect(
      service.render({ voice: 'professional', melody: 'nothing-here' }, 'client'),
    ).rejects.toThrow(new NotFoundException('No such melody'));
  });

  it.each([
    ['not MIDI', { voice: 'professional', midiBase64: 'bm90IG1pZGk=' }, 'Not a readable MIDI file'],
    ['without notes', upload(), 'The file has no melody notes.'],
    ['longer than 60 s', upload(...note(0, 121 * BEAT, 60)), 'The melody must last at most 60 s.'],
  ] as const)('refuses an upload %s', async (_, request, message) => {
    const refusal = service.render(request, 'client');
    await expect(refusal).rejects.toThrow(UnprocessableEntityException);
    await expect(service.render(request, 'client')).rejects.toThrow(message);
  });

  it('accepts a melody of exactly 60 s', async () => {
    const render = await service.render(upload(...note(0, 120 * BEAT, 60)), 'client');

    expect(render.curves.f0Hz).toHaveLength(15_000);
  });

  it('passes on failures that are not the melody’s fault', async () => {
    const voices = new VoicesService('/nowhere');
    voices.manifest = () => {
      throw new RangeError('broken');
    };
    const broken = new RendersService(melodies, voices, null, metrics);

    await expect(broken.render(upload(...note(0, BEAT, 60)), 'client')).rejects.toThrow(RangeError);
  });

  it('starts the model’s render when the voice has a deployed model', async () => {
    const jobs = new RenderJobs(endpoint, metrics.renderEvents());
    const rendering = new RendersService(melodies, new VoicesService(deployed()), jobs, metrics);
    const { job } = await rendering.render(upload(...note(0, BEAT, 60)), 'client');

    expect(job?.status).toBe('queued');
    const done = await rendering.status(job?.id ?? '');
    expect(done).toMatchObject({ status: 'completed', modelVersion: 'model-professional-1' });
    expect(rendering.audio(job?.id ?? '').toString()).toBe('fLaC');
  });

  it('answers 404 for an unknown render or its audio', async () => {
    await expect(service.status('nope')).rejects.toThrow(NotFoundException);
    expect(() => service.audio('nope')).toThrow(NotFoundException);
  });
});
