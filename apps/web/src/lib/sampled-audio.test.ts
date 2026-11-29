// @vitest-environment node
import { readFile } from 'node:fs/promises';

import { fundamentalHz, midiToHz, type Melody } from '@trombone-synth/performance';
import { SoundBankLoader } from 'spessasynth_core';
import { describe, expect, it, vi } from 'vitest';

import { renderSampled, SAMPLE_RATE } from './sampled-audio';

const soundBank = async () => {
  const file = await readFile(new URL('../../public/soundfonts/trombone.sf3', import.meta.url));
  return SoundBankLoader.fromArrayBuffer(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
  );
};

// C3 for three seconds, sliding up five semitones to F3 between 1 s and 2 s.
const slide: Melody = {
  notes: [{ start: 0, end: 3, pitch: 48, velocity: 100, legato: false }],
  bends: Array.from({ length: 51 }, (_, step) => ({ time: 1 + step / 50, semitones: step / 10 })),
  volume: [],
  expression: [],
  duration: 3,
};

const level = (samples: Float32Array, from: number, to: number) =>
  samples
    .slice(from * SAMPLE_RATE, to * SAMPLE_RATE)
    .reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);

describe('renderSampled', () => {
  it('bends a sounding note through a slide, then falls silent', async () => {
    const samples = await renderSampled(slide, await soundBank());

    expect(samples.length / SAMPLE_RATE).toBe(4);
    expect(fundamentalHz(samples, SAMPLE_RATE, 0.5) / midiToHz(48)).toBeCloseTo(1, 1);
    expect(fundamentalHz(samples, SAMPLE_RATE, 1.45) / midiToHz(50.5)).toBeCloseTo(1, 1);
    expect(fundamentalHz(samples, SAMPLE_RATE, 2.5) / midiToHz(53)).toBeCloseTo(1, 1);
    expect(level(samples, 0, 4)).toBeCloseTo(0.8, 5);
    expect(level(samples, 3.9, 4)).toBeLessThan(0.01);
  });

  it('plays notes at their own pitch and velocity, silent in rests', async () => {
    const melody: Melody = {
      notes: [
        { start: 0, end: 0.5, pitch: 58, velocity: 110, legato: false },
        { start: 1.5, end: 2, pitch: 46, velocity: 40, legato: false },
      ],
      bends: [],
      volume: [],
      expression: [],
      duration: 2,
    };
    const samples = await renderSampled(melody, await soundBank());

    expect(fundamentalHz(samples, SAMPLE_RATE, 0.2) / midiToHz(58)).toBeCloseTo(1, 1);
    expect(fundamentalHz(samples, SAMPLE_RATE, 1.7) / midiToHz(46)).toBeCloseTo(1, 1);
    expect(level(samples, 1.2, 1.5)).toBeLessThan(0.01);
    expect(level(samples, 1.5, 2)).toBeLessThan(level(samples, 0, 0.5) / 2);
  });

  it('pauses now and then on long melodies', async () => {
    const pause = vi.fn(() => Promise.resolve());

    await renderSampled(slide, await soundBank(), pause);

    expect(pause).toHaveBeenCalledTimes(4);
  });

  it('keeps only the trombone in the sound bank', async () => {
    const bank = await soundBank();

    expect(bank.presets.map(({ name, program }) => [name, program])).toEqual([['Trombone', 57]]);
  });

  it('stops when a pause rejects', async () => {
    const pause = () => Promise.reject(new Error('cancelled'));

    await expect(renderSampled(slide, await soundBank(), pause)).rejects.toThrow('cancelled');
  });
});
