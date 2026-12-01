import { bendAt, type Melody } from '@trombone-synth/performance';

/** A point on a note's line: seconds, and pitch in MIDI note numbers with bends applied. */
export interface RollPoint {
  time: number;
  pitch: number;
}

interface Roll {
  /** One line per note, following its bends. */
  lines: RollPoint[][];
  low: number;
  high: number;
  duration: number;
}

/** The smallest pitch span drawn, so a melody of a few notes is not stretched floor to ceiling. */
const MIN_SPAN = 12;

/**
 * Lay a melody out for drawing: each note is a line from its start to its end at its pitch, which
 * steps at every bend while it sounds, so a slide shows as the line moving.
 */
export function layOut({ notes, bends, duration }: Melody): Roll {
  const lines = notes.map(({ start, end, pitch }) => {
    const during = bends.filter(({ time }) => time > start && time < end);
    const points: RollPoint[] = [{ time: start, pitch: pitch + bendAt(bends, start) }];
    for (const { time } of during) {
      const previous = points.at(-1)?.pitch ?? pitch;
      points.push({ time, pitch: previous }, { time, pitch: pitch + bendAt(bends, time) });
    }
    points.push({ time: end, pitch: points.at(-1)?.pitch ?? pitch });
    return points;
  });
  const pitches = lines.flat().map(({ pitch }) => pitch);
  const lowest = pitches.length > 0 ? Math.min(...pitches) : 60;
  const highest = pitches.length > 0 ? Math.max(...pitches) : 60;
  const padding = Math.max(1, (MIN_SPAN - (highest - lowest)) / 2);
  return { lines, low: lowest - padding, high: highest + padding, duration };
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

/** A MIDI note's name in the octave numbering where middle C is C4. */
export const noteName = (note: number) =>
  `${NAMES[((Math.round(note) % 12) + 12) % 12] ?? ''}${String(Math.floor(Math.round(note) / 12) - 1)}`;

/** The Cs within a range, to mark the octaves. */
export const octaveCs = (low: number, high: number) =>
  Array.from({ length: 11 }, (_, octave) => octave * 12).filter((c) => c > low && c < high);

/** What the roll shows, for those who cannot see it. */
export function describeRoll(melody: Melody): string {
  const pitches = melody.notes.map(({ pitch }) => pitch);
  if (pitches.length === 0) return 'No notes.';
  const count = `${String(pitches.length)} ${pitches.length === 1 ? 'note' : 'notes'}`;
  const slides = melody.bends.some(({ semitones }) => semitones !== 0) ? 'with' : 'without';
  return `${count} from ${noteName(Math.min(...pitches))} to ${noteName(Math.max(...pitches))}, ${slides} slides.`;
}
