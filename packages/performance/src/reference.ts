import { bendAt, type Bend, type Melody, type Note } from './melody.ts';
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

/** The note's pitch from its start, and again at every bend while it sounds. */
function frequencySteps(note: Note, bends: Bend[]): Point[] {
  const pitchAt = (time: number) => midiToHz(note.pitch + bendAt(bends, time));
  const during = bends.filter(({ time }) => time > note.start && time < note.end);
  return [note.start, ...during.map(({ time }) => time)].map((time) => ({
    time,
    value: pitchAt(time),
  }));
}

/**
 * Rise from silence, or from the last note's level when legato. Unless the next note is legato,
 * fall to silence, fitting the release before the next note so it never clicks.
 */
function envelope(note: Note, next: Note | undefined, previous: Point): Point[] {
  const level = PEAK * (note.velocity / 127);
  const attack = Math.min(ATTACK, (note.end - note.start) / 2);
  const peak = { time: note.start + attack, value: level };
  const rise = [{ time: note.start, value: note.legato ? previous.value : 0 }, peak];
  if (next?.legato) return rise;

  const crowded = next !== undefined && next.start - note.end < RELEASE;
  const silent = crowded ? next.start : note.end + RELEASE;
  const release = crowded ? Math.max(peak.time, next.start - RELEASE) : note.end;
  return [...rise, { time: release, value: level }, { time: silent, value: 0 }];
}

/** The pitch reference: a sine at each note's pitch, following pitch bend, silent in rests. */
export function referenceTone({ notes, bends }: Melody): Tone {
  const frequencyHz = notes.flatMap((note) => frequencySteps(note, bends));
  let last: Point = { time: 0, value: 0 };
  const gain = [last];
  notes.forEach((note, index) => {
    for (const point of envelope(note, notes[index + 1], last)) {
      gain.push(point);
      last = point;
    }
  });
  return { frequencyHz, gain, duration: last.time };
}
