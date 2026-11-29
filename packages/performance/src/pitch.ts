const A4_HZ = 440;
const A4_NOTE = 69;

/** Equal-temperament frequency of a MIDI note number; fractional notes express pitch bend. */
export function midiToHz(note: number): number {
  return A4_HZ * 2 ** ((note - A4_NOTE) / 12);
}

/**
 * The fundamental frequency over 0.1 s of audio from a time, by autocorrelation; `NaN` in
 * silence. The shortest strongly repeating period wins, so a rich tone is not mistaken for an
 * octave below. Audio past the end counts as silence.
 */
export function fundamentalHz(samples: ArrayLike<number>, rate: number, time: number): number {
  const start = Math.round(time * rate);
  const window = Math.round(0.1 * rate);
  const shortest = Math.round(rate / 1000);
  const longest = Math.round(rate / 40);
  const strengths = Array.from({ length: longest - shortest + 1 }, (_, index) => {
    let sum = 0;
    for (let i = start; i < start + window; i += 1) {
      sum += (samples[i] ?? 0) * (samples[i + shortest + index] ?? 0);
    }
    return sum;
  });
  const strongest = Math.max(...strengths);
  if (strongest <= 0) return Number.NaN;
  // A peak must rise from a lower neighbour; the shortest lag only falls into the first peak.
  const peak = strengths.findIndex(
    (strength, index) =>
      index > 0 &&
      strength >= 0.9 * strongest &&
      strength > Math.min(...strengths.slice(index - 1, index)) &&
      strength >= Math.max(...strengths.slice(index, index + 2)),
  );
  return rate / (shortest + peak);
}
