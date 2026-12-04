import type { Melody } from '@trombone-synth/performance';
import { describe, expect, it } from 'vitest';

import { cut, PASSAGE, passages, PASSAGES_PER_TUNE } from './passages.ts';

const RATE = 48_000;
const melody = (notes: [start: number, end: number][]): Melody => ({
  notes: notes.map(([start, end]) => ({ start, end, pitch: 53, velocity: 100, legato: false })),
  bends: [],
  volume: [],
  expression: [],
  duration: Math.max(0, ...notes.map(([, end]) => end)),
});
// A note a second, each lasting `held` seconds, `count` of them.
const steady = (count: number, held = 0.8) =>
  melody(Array.from({ length: count }, (_, index) => [index, index + held]));

describe('passages', () => {
  it('takes a short melody whole, with room for its last release', () => {
    expect(
      passages(
        melody([
          [0.5, 2],
          [2, 6],
        ]),
      ),
    ).toEqual([{ start: 0.45, end: 6.5 }]);
  });

  it('cuts a long melody into passages of about the target length that never overlap', () => {
    const found = passages(steady(40));

    expect(found).toHaveLength(PASSAGES_PER_TUNE);
    for (const { start, end } of found) {
      expect(end - start).toBeGreaterThanOrEqual(PASSAGE.least);
      expect(end - start).toBeLessThanOrEqual(PASSAGE.most + 0.5);
    }
    for (const [index, { start }] of found.slice(1).entries()) {
      // Each starts just before a note the one before has finished with.
      expect(start + 0.05).toBeGreaterThanOrEqual(found[index]?.end ?? Infinity);
    }
  });

  it('starts just before a note and ends after a note’s release, cut short by the next note', () => {
    // Notes every second, each held 0.8 s: the release runs into the next note after 0.2 s.
    expect(passages(steady(30))[0]).toEqual({ start: 0, end: 9 });
  });

  it('lets a note ring out when a rest follows it', () => {
    const notes: [number, number][] = [
      ...Array.from({ length: 9 }, (_, index): [number, number] => [index, index + 0.8]),
      [20, 21],
      [21, 22],
    ];

    expect(passages(melody(notes))[0]).toEqual({ start: 0, end: 8.8 + 0.5 });
  });

  it('skips notes that start no passage of a fitting length', () => {
    // One long note, then steady notes: no passage can start on the long one.
    const notes: [number, number][] = [
      [0, 12],
      ...Array.from({ length: 20 }, (_, index): [number, number] => [13 + index, 13.8 + index]),
    ];

    expect(passages(melody(notes))[0]?.start).toBeCloseTo(12.95);
  });

  it('finds nothing without notes', () => {
    expect(passages(melody([]))).toEqual([]);
  });
});

describe('cut', () => {
  const ones = (seconds: number) => ({
    samples: new Float32Array(seconds * RATE).fill(1),
    sampleRate: RATE,
  });

  it('cuts the passage’s samples, faded in and out', () => {
    const { samples } = cut(ones(10), { start: 1, end: 3 });

    expect(samples).toHaveLength(2 * RATE);
    expect(samples[0]).toBe(0);
    expect(samples[RATE]).toBe(1);
    expect(samples.at(-1)).toBe(0);
    expect(samples[0.01 * RATE]).toBeCloseTo(0.5, 2);
  });

  it('pads with silence past the end of the audio', () => {
    const { samples } = cut(ones(2), { start: 1, end: 3 });

    expect(samples).toHaveLength(2 * RATE);
    expect(samples[0.5 * RATE]).toBe(1);
    expect(samples[1.5 * RATE]).toBe(0);
  });
});
