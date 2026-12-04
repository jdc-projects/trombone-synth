import type { Melody } from '@trombone-synth/performance';

import type { Audio } from './flac.ts';

/** How long a passage is meant to last, and the most and least it may, in seconds. */
export const PASSAGE = { target: 9, least: 7, most: 11 } as const;
/** Passages taken from one melody at most, so no tune outweighs the rest. */
export const PASSAGES_PER_TUNE = 3;
/** A passage starts this far before its first note, so the attack is whole. */
const LEAD = 0.05;
/** And runs on this far past its last note for the release, unless the next note starts first. */
const TAIL = 0.5;
const FADE_IN = 0.02;
const FADE_OUT = 0.1;

/** Where a passage sits on the melody's timeline, in seconds. */
interface Passage {
  start: number;
  end: number;
}

/**
 * Passages of about `PASSAGE.target` seconds, each from the start of a note to the end of a later
 * one, one after another and never overlapping. A melody too short for one is a passage whole.
 * Every source keeps the melody's timing, so the same times cut the same notes from each.
 */
export function passages({ notes }: Melody): Passage[] {
  const sorted = notes.toSorted((a, b) => a.start - b.start);
  // Each note's release runs on until the next note starts, at most.
  const spans = sorted.map(({ start, end }, index) => ({
    start,
    end,
    release: Math.min(end + TAIL, sorted[index + 1]?.start ?? Infinity),
  }));
  const first = spans[0];
  if (!first) return [];
  const finish = Math.max(...spans.map(({ end }) => end));
  if (finish - first.start <= PASSAGE.most) {
    return [{ start: Math.max(0, first.start - LEAD), end: finish + TAIL }];
  }

  const found: Passage[] = [];
  let rest = spans;
  while (found.length < PASSAGES_PER_TUNE) {
    const head = rest[0];
    if (!head) break;
    const length = ({ end }: { end: number }) => end - head.start;
    const [best] = rest
      .filter((span) => length(span) >= PASSAGE.least && length(span) <= PASSAGE.most)
      .toSorted(
        (a, b) => Math.abs(length(a) - PASSAGE.target) - Math.abs(length(b) - PASSAGE.target),
      );
    // The lead-in never reaches back into the passage before.
    const start = Math.max(0, found.at(-1)?.end ?? 0, head.start - LEAD);
    if (best) found.push({ start, end: best.release });
    rest = best ? rest.filter(({ start }) => start >= best.end) : rest.slice(1);
  }
  return found;
}

/**
 * The passage cut from `audio`, faded in and out so neither edge clicks; silence where the audio
 * ends early.
 */
export function cut({ samples, sampleRate }: Audio, { start, end }: Passage): Audio {
  const from = Math.round(start * sampleRate);
  const length = Math.round((end - start) * sampleRate);
  const out = new Float32Array(length);
  out.set(samples.subarray(from, from + length));
  const fadeIn = FADE_IN * sampleRate;
  const fadeOut = FADE_OUT * sampleRate;
  return {
    samples: out.map(
      (sample, index) => sample * Math.min(1, index / fadeIn, (length - 1 - index) / fadeOut),
    ),
    sampleRate,
  };
}
