import { describe, expect, it } from 'vitest';

import { loudness, peak } from './loudness.ts';

const RATE = 48_000;
const sine = (hz: number, amplitude: number, seconds: number) =>
  Float32Array.from(
    { length: Math.round(seconds * RATE) },
    (_, index) => amplitude * Math.sin((2 * Math.PI * hz * index) / RATE),
  );
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

describe('loudness', () => {
  it('reads a full-scale 997 Hz tone as -3.01 LUFS, as BS.1770 specifies', () => {
    expect(loudness({ samples: sine(997, 1, 5), sampleRate: RATE })).toBeCloseTo(-3.01, 1);
  });

  it('falls 20 LU for a tenth of the amplitude', () => {
    const loud = loudness({ samples: sine(440, 0.5, 5), sampleRate: RATE });
    const quiet = loudness({ samples: sine(440, 0.05, 5), sampleRate: RATE });

    expect(loud - quiet).toBeCloseTo(20, 1);
  });

  it('weights the head’s shelf: a high tone reads louder than a low one of the same level', () => {
    const low = loudness({ samples: sine(100, 0.5, 5), sampleRate: RATE });
    const high = loudness({ samples: sine(4000, 0.5, 5), sampleRate: RATE });

    expect(high - low).toBeGreaterThan(3);
  });

  it('leaves silence and near-silence out', () => {
    const tone = sine(997, 1, 5);
    const withSilence = join(tone, new Float32Array(5 * RATE));
    const withHush = join(tone, sine(997, 0.01, 5));

    // Averaged in, the silence would make it 3 LU quieter; only the blocks straddling the edge,
    // partly tone, still count.
    expect(loudness({ samples: withSilence, sampleRate: RATE })).toBeGreaterThan(-3.25);
    // 40 LU down is past the relative gate, so it does not count either.
    expect(loudness({ samples: withHush, sampleRate: RATE })).toBeGreaterThan(-3.25);
  });

  it('has no loudness for silence or too short a sound', () => {
    expect(loudness({ samples: new Float32Array(RATE), sampleRate: RATE })).toBe(-Infinity);
    expect(loudness({ samples: sine(997, 1, 0.3), sampleRate: RATE })).toBe(-Infinity);
  });

  it('measures only at 48 kHz', () => {
    expect(() => loudness({ samples: sine(997, 1, 1), sampleRate: 44_100 })).toThrow('48000 Hz');
  });
});

describe('peak', () => {
  it('is the largest absolute sample', () => {
    expect(peak({ samples: Float32Array.of(0.25, -0.75, 0.5), sampleRate: RATE })).toBe(0.75);
  });
});
