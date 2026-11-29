import { bendAt, type Melody } from './melody.ts';
import { midiToHz } from './pitch.ts';

/** A value for an audio parameter to reach at a time, in seconds. */
export interface Point {
  time: number;
  value: number;
}

export interface Tone {
  /** Steps: hold each value from its time. */
  frequencyHz: Point[];
  /** Ramps: move linearly from one point to the next. */
  gain: Point[];
  /** When the last sound has died away. */
  duration: number;
}

const ATTACK = 0.01;
const RELEASE = 0.03;
const PEAK = 0.4;

/** The pitch reference: a sine at each note's pitch, following pitch bend, silent in rests. */
export function referenceTone({ notes, bends }: Melody): Tone {
  const frequencyHz: Point[] = [];
  const gain: Point[] = [{ time: 0, value: 0 }];
  let previous = 0;
  let duration = 0;

  notes.forEach((note, index) => {
    const pitchAt = (time: number) => midiToHz(note.pitch + bendAt(bends, time));
    frequencyHz.push({ time: note.start, value: pitchAt(note.start) });
    for (const bend of bends) {
      if (bend.time > note.start && bend.time < note.end) {
        frequencyHz.push({ time: bend.time, value: pitchAt(bend.time) });
      }
    }

    // Short notes get a shorter attack, and a release never runs into the next note.
    const level = PEAK * (note.velocity / 127);
    const attack = Math.min(ATTACK, (note.end - note.start) / 2);
    gain.push({ time: note.start, value: note.legato ? previous : 0 });
    gain.push({ time: note.start + attack, value: level });

    const next = notes[index + 1];
    if (!next?.legato) {
      const silent = Math.min(note.end + RELEASE, next?.start ?? Infinity);
      gain.push({ time: note.end, value: level }, { time: silent, value: 0 });
      duration = silent;
    }
    previous = level;
  });

  return { frequencyHz, gain, duration };
}
