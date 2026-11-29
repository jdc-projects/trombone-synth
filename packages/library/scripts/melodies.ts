/** The generated melodies, written as MIDI so the library is reproducible. */
import {
  bend,
  bendRange,
  cc,
  midiFile,
  note,
  tempo,
  TICKS_PER_BEAT as BEAT,
  type At,
} from '@trombone-synth/performance/writing';

import { tuneMidi } from './score.ts';
import { PUBLIC_DOMAIN_TUNES, TEST_TUNES } from './tunes.ts';

const BPM = 90;
const TROMBONE_PROGRAM = 57; // General MIDI 58, zero-based
const BEND_RANGE = 12; // a trombone slide spans six semitones; leave room either side
const BEND_STEP = BEAT / 48;
const MAX_BEND = 8191;

function track(title: string, events: At[]): Uint8Array {
  const header: At[] = [
    { at: 0, deltaTime: 0, meta: true, type: 'trackName', text: title },
    tempo(0, Math.round(60_000_000 / BPM)),
    { at: 0, deltaTime: 0, type: 'programChange', channel: 0, programNumber: TROMBONE_PROGRAM },
    ...bendRange(0, BEND_RANGE),
    bend(0, 0),
  ];
  return midiFile([[...header, ...events]]);
}

/** Detached notes, one beat apart, sounding for most of the beat. */
function detached(pitches: number[], beats = 1): At[] {
  return pitches.flatMap((pitch, index) =>
    note(index * beats * BEAT, Math.round(beats * BEAT * 0.85), pitch, 0, 90),
  );
}

/** A slide from one pitch to another by an even sweep of pitch bend, back to centre at the end. */
function slide(at: number, beats: number, from: number, to: number, hold: number): At[] {
  const length = beats * BEAT;
  const steps = Math.round(length / BEND_STEP);
  const sweep = Array.from({ length: steps + 1 }, (_, step) => {
    const semitones = ((to - from) * step) / steps;
    return bend(
      at + hold * BEAT + step * BEND_STEP,
      Math.round((semitones / BEND_RANGE) * MAX_BEND),
    );
  });
  const end = at + (hold + beats + hold) * BEAT;
  return [...note(at, end - at, from, 0, 96), ...sweep, bend(end, 0)];
}

const B_FLAT_MAJOR = [46, 48, 50, 51, 53, 55, 57, 58];
const F_MAJOR_ARPEGGIO = [41, 45, 48, 53, 57, 60, 65];

/** Each note starts before the last has ended, so it is played legato. */
const legato = (pitches: number[]): At[] =>
  pitches.flatMap((pitch, index) => note(index * BEAT, BEAT + BEAT / 8, pitch, 0, 84));

export const MELODIES: Record<string, () => Uint8Array> = {
  'slide-showcase': () =>
    track('Slide showcase', [
      ...slide(0, 2, 46, 52, 1),
      ...slide(5 * BEAT, 1.5, 53, 48, 0.5),
      ...slide(9 * BEAT, 1, 50, 53, 1),
      ...slide(13 * BEAT, 0.5, 53, 58, 0.5),
      ...slide(16 * BEAT, 3, 58, 46, 1),
      cc(0, 11, 127),
    ]),
  'legato-phrase': () => track('Legato phrase', legato([53, 55, 57, 58, 60, 58, 57, 55, 53])),
  'b-flat-major-scale': () =>
    track('B♭ major scale', detached([...B_FLAT_MAJOR, ...B_FLAT_MAJOR.toReversed().slice(1)])),
  'f-major-arpeggio': () =>
    track(
      'F major arpeggio',
      detached([...F_MAJOR_ARPEGGIO, ...F_MAJOR_ARPEGGIO.toReversed().slice(1)], 0.5),
    ),
  ...Object.fromEntries(
    [...PUBLIC_DOMAIN_TUNES, ...TEST_TUNES].map((tune) => [tune.id, () => tuneMidi(tune)]),
  ),
};
