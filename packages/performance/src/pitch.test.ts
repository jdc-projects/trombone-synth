import { describe, expect, it } from 'vitest';

import { midiToHz } from './pitch.ts';

describe('midiToHz', () => {
  it.each([
    [69, 440],
    [57, 220],
    [81, 880],
  ])('maps MIDI note %d to %d Hz', (note, hz) => {
    expect(midiToHz(note)).toBeCloseTo(hz, 6);
  });

  it('places a half-semitone bend between neighbouring notes', () => {
    expect(midiToHz(69.5)).toBeGreaterThan(midiToHz(69));
    expect(midiToHz(69.5)).toBeLessThan(midiToHz(70));
  });
});
