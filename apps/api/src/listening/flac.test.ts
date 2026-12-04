import { describe, expect, it } from 'vitest';

import { decodeFlac, encodeFlac } from './flac.ts';

const RATE = 48_000;
const tone = (seconds: number) =>
  Float32Array.from(
    { length: seconds * RATE },
    (_, index) => 0.5 * Math.sin((2 * Math.PI * 220 * index) / RATE),
  );

describe('FLAC', () => {
  it('round-trips 16-bit audio exactly', async () => {
    const samples = tone(1);
    const decoded = await decodeFlac(await encodeFlac({ samples, sampleRate: RATE }));

    expect(decoded.sampleRate).toBe(RATE);
    expect(decoded.samples).toHaveLength(samples.length);
    const worst = decoded.samples.reduce(
      (most, sample, index) => Math.max(most, Math.abs(sample - (samples[index] ?? 0))),
      0,
    );
    expect(worst).toBeLessThanOrEqual(0.5 / 0x7fff);
  });

  it('compresses, and records its length', async () => {
    const bytes = await encodeFlac({ samples: tone(2), sampleRate: RATE });

    expect(bytes.subarray(0, 4).toString('latin1')).toBe('fLaC');
    expect(bytes.length).toBeLessThan(2 * RATE * 2 * 0.75);
    // STREAMINFO's last 36 bits of rate, channels and depth are its total sample count.
    expect(bytes.readBigUInt64BE(18) & 0xf_ffff_ffffn).toBe(BigInt(2 * RATE));
  });

  it('clips what is past full scale', async () => {
    const samples = Float32Array.of(2, -2, 0.25);
    const { samples: decoded } = await decodeFlac(await encodeFlac({ samples, sampleRate: RATE }));

    expect([...decoded].map((sample) => Number(sample.toFixed(3)))).toEqual([1, -1, 0.25]);
  });

  it('refuses what is not FLAC', async () => {
    await expect(decodeFlac(new TextEncoder().encode('not audio'))).rejects.toThrow(
      'could not be decoded',
    );
  });
});
