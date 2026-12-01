import type { Melody } from '@trombone-synth/performance';
import { describe, expect, it } from 'vitest';

import { layOut, noteName, octaveCs } from './roll';

const note = (start: number, end: number, pitch: number) => ({
  start,
  end,
  pitch,
  velocity: 100,
  legato: false,
});
const melody = (notes: Melody['notes'], bends: Melody['bends'] = []): Melody => ({
  notes,
  bends,
  volume: [],
  expression: [],
  duration: Math.max(0, ...notes.map(({ end }) => end)),
});

describe('The piano roll layout', () => {
  it('draws a held note as a flat line', () => {
    expect(layOut(melody([note(0, 1, 60)])).lines).toEqual([
      [
        { time: 0, pitch: 60 },
        { time: 1, pitch: 60 },
      ],
    ]);
  });

  it('follows a slide, stepping at every bend while the note sounds', () => {
    const slide = melody(
      [note(0, 2, 46)],
      [
        { time: 0, semitones: 0 },
        { time: 1, semitones: 3 },
        { time: 1.5, semitones: 6 },
        { time: 3, semitones: 0 },
      ],
    );

    expect(layOut(slide).lines[0]).toEqual([
      { time: 0, pitch: 46 },
      { time: 1, pitch: 46 },
      { time: 1, pitch: 49 },
      { time: 1.5, pitch: 49 },
      { time: 1.5, pitch: 52 },
      { time: 2, pitch: 52 },
    ]);
  });

  it('spans at least an octave, centred on the notes, with room above and below', () => {
    const { low, high } = layOut(melody([note(0, 1, 60), note(1, 2, 62)]));
    expect(high - low).toBe(12);
    expect((low + high) / 2).toBe(61);

    const wide = layOut(melody([note(0, 1, 40), note(1, 2, 70)]));
    expect(wide.low).toBe(39);
    expect(wide.high).toBe(71);
  });

  it('names notes with middle C as C4, and finds the octaves to mark', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(46)).toBe('B♭2');
    expect(noteName(69)).toBe('A4');
    expect(octaveCs(40, 70)).toEqual([48, 60]);
  });
});
