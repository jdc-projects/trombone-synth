import type { Audio } from './flac.ts';

/**
 * ITU-R BS.1770-5's K-weighting at 48 kHz, the rate every source renders at: a high shelf for the
 * head, then a high-pass, each a biquad as `[b0, b1, b2, a1, a2]`.
 */
const K_WEIGHTING = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
] as const;
const RATE = 48_000;
const BLOCK = 0.4 * RATE;
const STEP = 0.1 * RATE;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;

const lufs = (meanSquare: number) => -0.691 + 10 * Math.log10(meanSquare);

function weighted(samples: Float32Array): Float64Array {
  let signal = Float64Array.from(samples);
  for (const [b0, b1, b2, a1, a2] of K_WEIGHTING) {
    const out = new Float64Array(signal.length);
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (const [index, x] of signal.entries()) {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      out[index] = y;
      [x2, x1, y2, y1] = [x1, x, y1, y];
    }
    signal = out;
  }
  return signal;
}

/**
 * Integrated loudness in LUFS, gated as BS.1770 gates it: 400 ms blocks every 100 ms, those
 * quieter than -70 LUFS left out, then those more than 10 LU below the rest. -Infinity for
 * silence, or audio shorter than a block.
 */
export function loudness({ samples, sampleRate }: Audio): number {
  if (sampleRate !== RATE) throw new Error(`Loudness is measured at ${String(RATE)} Hz only`);
  const signal = weighted(samples);
  const blocks: number[] = [];
  for (let start = 0; start + BLOCK <= signal.length; start += STEP) {
    let sum = 0;
    for (const value of signal.subarray(start, start + BLOCK)) sum += value * value;
    blocks.push(sum / BLOCK);
  }
  const mean = (values: number[]) =>
    values.reduce((total, value) => total + value, 0) / values.length;
  const audible = blocks.filter((block) => lufs(block) > ABSOLUTE_GATE);
  if (audible.length === 0) return -Infinity;
  const threshold = lufs(mean(audible)) + RELATIVE_GATE;
  return lufs(mean(audible.filter((block) => lufs(block) > threshold)));
}

/** The largest absolute sample. */
export function peak({ samples }: Audio): number {
  return samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
}
