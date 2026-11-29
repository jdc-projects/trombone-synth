import { describe, expect, it } from 'vitest';

import { fundamentalHz, midiToHz } from './pitch.ts';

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

describe('fundamentalHz', () => {
  // A low rate keeps the search quick under mutation testing; a period is then a few whole samples.
  const RATE = 8000;
  const tone = (partials: [hz: number, level: number][], seconds = 0.5) =>
    Float32Array.from({ length: seconds * RATE }, (_, i) =>
      partials.reduce(
        (sum, [hz, level]) => sum + level * Math.sin((2 * Math.PI * hz * i) / RATE),
        0,
      ),
    );

  it.each([41.2, 58.3, 70, 82.4, 110, 220, 466.2])('finds a sine at %d Hz', (hz) => {
    expect(fundamentalHz(tone([[hz, 1]]), RATE, 0.1) / hz).toBeCloseTo(1, 1);
  });

  it('finds the fundamental of a rich tone, not an octave below or above', () => {
    const brassy = tone([
      [116.5, 0.5],
      [233, 1],
      [349.5, 0.8],
      [466, 0.4],
    ]);

    expect(fundamentalHz(brassy, RATE, 0.2) / 116.5).toBeCloseTo(1, 1);
  });

  it('reads the time it is given', () => {
    const glide = Float32Array.of(...tone([[110, 1]]), ...tone([[165, 1]]));

    expect(fundamentalHz(glide, RATE, 0.1) / 110).toBeCloseTo(1, 1);
    expect(fundamentalHz(glide, RATE, 0.6) / 165).toBeCloseTo(1, 1);
  });

  it('treats audio past the end as silence', () => {
    expect(fundamentalHz(tone([[220, 1]], 0.12), RATE, 0.05) / 220).toBeCloseTo(1, 1);
    expect(fundamentalHz(tone([[220, 1]]), RATE, 1)).toBeNaN();
  });

  it('has no pitch in silence', () => {
    expect(fundamentalHz(new Float32Array(RATE), RATE, 0.1)).toBeNaN();
  });
});
