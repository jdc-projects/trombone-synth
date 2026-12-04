// @vitest-environment node
import { SAMPLE_RATE } from '@trombone-synth/performance/sampled';
import { describe, expect, it } from 'vitest';

import {
  alignToMelody,
  fetchRecording,
  onsetOf,
  recordingRequest,
  recordingUrl,
} from './recording';

/** Quiet room noise, then a tone from `onset` seconds. */
function take(seconds: number, onset: number): Float32Array {
  const samples = new Float32Array(seconds * SAMPLE_RATE);
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / SAMPLE_RATE;
    const noise = 0.0005 * Math.sin(index * 12.9898);
    samples[index] = noise + (time >= onset ? 0.5 * Math.sin(2 * Math.PI * 220 * time) : 0);
  }
  return samples;
}

describe('recordings', () => {
  it('finds where the playing starts, above the room noise', () => {
    expect(onsetOf(take(3, 1.25)) / SAMPLE_RATE).toBeCloseTo(1.25, 1);
    expect(onsetOf(new Float32Array(1000))).toBe(0);
  });

  it('trims a lead-in so the playing starts with the first note', () => {
    const aligned = alignToMelody(take(3, 1.25), 0.5);
    expect(onsetOf(aligned) / SAMPLE_RATE).toBeCloseTo(0.5, 1);
    expect(aligned.length / SAMPLE_RATE).toBeCloseTo(2.25, 1);
  });

  it('pads with silence when the melody starts later than the playing', () => {
    const aligned = alignToMelody(take(2, 0.2), 1);
    expect(onsetOf(aligned) / SAMPLE_RATE).toBeCloseTo(1, 1);
    expect(aligned.length / SAMPLE_RATE).toBeCloseTo(2.8, 1);
  });

  it('asks only for a library melody, once its notes are read', () => {
    const notes = { notes: [{ start: 0.25 }] };
    expect(recordingRequest({ melody: 'low-tide' }, notes)).toEqual({
      melody: 'low-tide',
      firstNoteSeconds: 0.25,
    });
    expect(recordingRequest({ melody: 'low-tide' }, { notes: [] })).toEqual({
      melody: 'low-tide',
      firstNoteSeconds: 0,
    });
    expect(recordingRequest({ melody: 'low-tide' }, undefined)).toBeUndefined();
    expect(recordingRequest({ midi: new Uint8Array() }, notes)).toBeUndefined();
  });

  it('refuses to fetch without a library melody', async () => {
    await expect(fetchRecording(undefined, 'open', new AbortController().signal)).rejects.toThrow(
      'No library melody',
    );
  });

  it('asks for a tune in a voice', () => {
    expect(recordingUrl('low-tide', 'cup')).toBe('/api/v1/melodies/low-tide/recordings/cup');
  });
});
