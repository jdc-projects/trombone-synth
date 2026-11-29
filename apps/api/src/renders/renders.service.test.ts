import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { RenderRequest } from '@trombone-synth/contracts';
import { midiFile, note, TICKS_PER_BEAT as BEAT } from '@trombone-synth/performance/writing';
import { beforeAll, describe, expect, it } from 'vitest';

import { MelodiesService } from '../melodies/melodies.service.ts';
import { VoicesService } from '../voices/voices.service.ts';
import { RendersService } from './renders.service.ts';

// At the default 120 bpm a beat lasts half a second.
const upload = (...events: Parameters<typeof midiFile>[0][number]): RenderRequest => ({
  voice: 'professional',
  midiBase64: Buffer.from(midiFile([events])).toString('base64'),
});

describe('RendersService', () => {
  const melodies = new MelodiesService();
  const service = new RendersService(melodies, new VoicesService());
  beforeAll(() => melodies.onModuleInit());

  it('makes curves for a library melody, at the frame rate, of equal length', () => {
    const { curves, notesMoved, notesClamped } = service.render({
      voice: 'professional',
      melody: 'slide-showcase',
    });

    expect(curves.frameRate).toBe(250);
    expect(curves.f0Hz.length).toBeGreaterThan(14 * 250);
    expect(curves.loudnessDb).toHaveLength(curves.f0Hz.length);
    expect([notesMoved, notesClamped]).toEqual([0, 0]);
  });

  it('makes curves for an upload, reporting the notes moved into range', () => {
    const render = service.render(upload(...note(0, BEAT, 96), ...note(BEAT, BEAT, 60)));

    expect(render.curves.f0Hz[60]).toBe(523.25);
    expect([render.notesMoved, render.notesClamped]).toEqual([1, 0]);
  });

  it('fits the range of the voice asked for', () => {
    const request = upload(...note(0, BEAT, 74));

    expect(service.render(request).notesMoved).toBe(0);
    expect(service.render({ ...request, voice: 'open' }).notesMoved).toBe(1);
  });

  it('answers 404 for a melody not in the library', () => {
    expect(() => service.render({ voice: 'professional', melody: 'nothing-here' })).toThrow(
      new NotFoundException('No such melody'),
    );
  });

  it.each([
    ['not MIDI', { voice: 'professional', midiBase64: 'bm90IG1pZGk=' }, 'Not a readable MIDI file'],
    ['without notes', upload(), 'The file has no melody notes.'],
    ['longer than 60 s', upload(...note(0, 121 * BEAT, 60)), 'The melody must last at most 60 s.'],
  ] as const)('refuses an upload %s', (_, request, message) => {
    expect(() => service.render(request)).toThrow(UnprocessableEntityException);
    expect(() => service.render(request)).toThrow(message);
  });

  it('accepts a melody of exactly 60 s', () => {
    expect(service.render(upload(...note(0, 120 * BEAT, 60))).curves.f0Hz).toHaveLength(15_000);
  });

  it('passes on failures that are not the melody’s fault', () => {
    const voices = new VoicesService();
    voices.manifest = () => {
      throw new RangeError('broken');
    };
    const broken = new RendersService(melodies, voices);

    expect(() => broken.render(upload(...note(0, BEAT, 60)))).toThrow(RangeError);
  });
});
