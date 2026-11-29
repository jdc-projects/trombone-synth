import { describe, expect, it } from 'vitest';

import type { Melody, Note } from './melody.ts';
import { midiToHz } from './pitch.ts';
import { referenceTone } from './reference.ts';

const note = (start: number, end: number, pitch: number, extra: Partial<Note> = {}): Note => ({
  start,
  end,
  pitch,
  velocity: 127,
  legato: false,
  ...extra,
});
const melody = (notes: Note[], bends: Melody['bends'] = []): Melody => ({
  notes,
  bends,
  volume: [],
  expression: [],
  duration: notes.at(-1)?.end ?? 0,
});

describe('referenceTone', () => {
  it('plays each note at its pitch and falls silent in rests', () => {
    const tone = referenceTone(melody([note(0, 1, 69), note(2, 3, 57, { velocity: 63.5 })]));

    expect(tone.frequencyHz).toEqual([
      { time: 0, value: 440 },
      { time: 2, value: 220 },
    ]);
    expect(tone.gain).toEqual([
      { time: 0, value: 0 },
      { time: 0, value: 0 },
      { time: 0.01, value: 0.4 },
      { time: 1, value: 0.4 },
      { time: 1.03, value: 0 },
      { time: 2, value: 0 },
      { time: 2.01, value: 0.2 },
      { time: 3, value: 0.2 },
      { time: 3.03, value: 0 },
    ]);
    expect(tone.duration).toBe(3.03);
  });

  it('follows pitch bend within and across notes', () => {
    const bends = [
      { time: 0.5, semitones: 12 },
      { time: 1.5, semitones: 0 },
      { time: 5, semitones: 1 },
    ];
    const tone = referenceTone(melody([note(0, 1, 57), note(1, 2, 57)], bends));

    expect(tone.frequencyHz).toEqual([
      { time: 0, value: 220 },
      { time: 0.5, value: 440 },
      { time: 1, value: 440 },
      { time: 1.5, value: 220 },
    ]);
  });

  it('leaves a bend at the very end of a note to the next note', () => {
    const tone = referenceTone(
      melody([note(0, 1, 57), note(2, 3, 57)], [{ time: 1, semitones: 12 }]),
    );

    expect(tone.frequencyHz).toEqual([
      { time: 0, value: 220 },
      { time: 2, value: 440 },
    ]);
  });

  it('carries the level through legato notes without a gap', () => {
    const tone = referenceTone(
      melody([note(0, 1, 60), note(1, 2, 62, { legato: true, velocity: 63.5 })]),
    );

    expect(tone.gain).toEqual([
      { time: 0, value: 0 },
      { time: 0, value: 0 },
      { time: 0.01, value: 0.4 },
      { time: 1, value: 0.4 },
      { time: 1.01, value: 0.2 },
      { time: 2, value: 0.2 },
      { time: 2.03, value: 0 },
    ]);
  });

  it('fits the release before a note that follows straight on', () => {
    const tone = referenceTone(melody([note(0, 1, 60), note(1, 2, 62)]));

    expect(tone.gain.slice(3, 6)).toEqual([
      { time: 0.97, value: 0.4 },
      { time: 1, value: 0 },
      { time: 1, value: 0 },
    ]);
  });

  it('keeps points in time order for very short and close notes', () => {
    const tone = referenceTone(melody([note(2, 2.004, 60), note(2.01, 3, 62)]));

    expect(tone.gain.slice(1, 6)).toEqual([
      { time: 2, value: 0 },
      { time: 2.002, value: 0.4 },
      { time: 2.002, value: 0.4 },
      { time: 2.01, value: 0 },
      { time: 2.01, value: 0 },
    ]);
  });

  it('is silent for an empty melody', () => {
    expect(referenceTone(melody([]))).toEqual({
      frequencyHz: [],
      gain: [{ time: 0, value: 0 }],
      duration: 0,
    });
  });

  it('uses equal temperament', () => {
    expect(referenceTone(melody([note(0, 1, 60)])).frequencyHz[0]?.value).toBeCloseTo(midiToHz(60));
  });
});
