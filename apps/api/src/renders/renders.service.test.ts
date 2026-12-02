import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { HttpStatus, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { RenderRequest } from '@trombone-synth/contracts';
import { midiFile, note, TICKS_PER_BEAT as BEAT } from '@trombone-synth/performance/writing';
import { beforeAll, describe, expect, it } from 'vitest';

import { MelodiesService } from '../melodies/melodies.service.ts';
import { MetricsService } from '../metrics/metrics.service.ts';
import { VoicesService } from '../voices/voices.service.ts';
import { RenderRefusal, type RenderJobs } from './render-jobs.ts';
import { RendersService } from './renders.service.ts';

// At the default 120 bpm a beat lasts half a second.
const upload = (...events: Parameters<typeof midiFile>[0][number]): RenderRequest => ({
  voice: 'professional',
  midiBase64: Buffer.from(midiFile([events])).toString('base64'),
});

/**
 * A models folder with the professional model deployed, and its larger variant, as
 * `npm run models` lays them out.
 */
function deployed(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'models-'));
  for (const [name, run] of [
    ['professional', { releaseTag: 'model-professional-1', model: 'professional' }],
    [
      'professional-larger',
      { releaseTag: 'model-professional-larger-1', model: 'professional', variant: 'larger' },
    ],
  ] as const) {
    mkdirSync(path.join(folder, name));
    writeFileSync(path.join(folder, name, 'run.json'), JSON.stringify(run));
  }
  return folder;
}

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
    const started: unknown[] = [];
    const job = { id: 'job-1', status: 'queued' as const, elapsedSeconds: 0 };
    const jobs = {
      start: (input: unknown, version: string) => {
        started.push([input, version]);
        return Promise.resolve(job);
      },
      status: () => Promise.resolve({ ...job, status: 'completed' as const }),
      audio: () => Promise.resolve(Buffer.from('fLaC')),
    } as unknown as RenderJobs;
    const rendering = new RendersService(melodies, new VoicesService(deployed()), jobs, metrics);
    const render = await rendering.render(upload(...note(0, BEAT, 60)), 'client');

    expect(render.job).toEqual(job);
    expect(started[0]).toMatchObject([
      { version: 1, voice: 'professional' },
      'model-professional-1',
    ]);
    // The default variant is left out, so the worker reads the request as before variants.
    expect(started[0]).not.toHaveProperty('0.variant');
    expect(await rendering.status('job-1')).toMatchObject({ status: 'completed' });
    expect((await rendering.audio('job-1')).toString()).toBe('fLaC');

    await rendering.render({ ...upload(...note(0, BEAT, 60)), variant: 'larger' }, 'client');
    expect(started[1]).toMatchObject([
      { version: 1, voice: 'professional', variant: 'larger' },
      'model-professional-larger-1',
    ]);
  });

  it('gives only the curves for a variant that is not deployed', async () => {
    const start = () => Promise.reject(new Error('must not start'));
    const jobs = { start } as unknown as RenderJobs;
    const rendering = new RendersService(melodies, new VoicesService(deployed()), jobs, metrics);
    const render = await rendering.render(
      { ...upload(...note(0, BEAT, 60)), variant: 'larger-longer' },
      'client',
    );

    expect(render.job).toBeNull();
  });

  it.each([
    ['rate', HttpStatus.TOO_MANY_REQUESTS],
    ['daily', HttpStatus.SERVICE_UNAVAILABLE],
    ['unavailable', HttpStatus.SERVICE_UNAVAILABLE],
  ] as const)('answers a %s refusal with %i, saying why', async (reason, code) => {
    const refuse = () => Promise.reject(new RenderRefusal(reason, `refused: ${reason}`));
    const jobs = { start: refuse, status: refuse, audio: refuse } as unknown as RenderJobs;
    const rendering = new RendersService(melodies, new VoicesService(deployed()), jobs, metrics);

    for (const call of [
      () => rendering.render(upload(...note(0, BEAT, 60)), 'client'),
      () => rendering.status('job-1'),
      () => rendering.audio('job-1'),
    ]) {
      await expect(call()).rejects.toMatchObject({
        message: `refused: ${reason}`,
        status: code,
      });
    }
  });

  it('passes on render failures that are not refusals', async () => {
    const jobs = {
      start: () => Promise.reject(new Error('endpoint down')),
    } as unknown as RenderJobs;
    const rendering = new RendersService(melodies, new VoicesService(deployed()), jobs, metrics);

    await expect(rendering.render(upload(...note(0, BEAT, 60)), 'client')).rejects.toThrow(
      'endpoint down',
    );
  });

  it('answers 404 for an unknown render or its audio', async () => {
    await expect(service.status('nope')).rejects.toThrow(NotFoundException);
    await expect(service.audio('nope')).rejects.toThrow(NotFoundException);
  });
});
