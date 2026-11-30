import { MAX_FRAMES, type VoiceManifest } from '@trombone-synth/contracts';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { fitRange, perform, progressAt } from './curves.ts';
import { MidiError, type Bend, type Melody, type Note } from './melody.ts';
import { midiToHz } from './pitch.ts';

/** Straight-line shapes, so every expected value can be worked out by hand. */
const linear = (seconds: number) => ({ seconds, progress: [0, 1] });
const VOICE: VoiceManifest = {
  id: 'professional',
  lowestNote: 40,
  highestNote: 64,
  loudnessDb: { min: -40, max: -10 },
  silenceDb: -80,
  attack: linear(0.04),
  release: linear(0.1),
  transitions: { slurred: linear(0.08), tongued: { ...linear(0.02), gapSeconds: 0.03 } },
};

const at = (start: number, end: number, pitch: number, extra: Partial<Note> = {}): Note => ({
  start,
  end,
  pitch,
  velocity: 127,
  legato: false,
  ...extra,
});
const melody = (notes: Note[], extra: Partial<Melody> = {}): Melody => ({
  notes,
  bends: [],
  volume: [],
  expression: [],
  duration: notes.at(-1)?.end ?? 0,
  ...extra,
});

/** The curves' values at a time, at 250 frames per second. */
function sample(curves: { f0Hz: number[]; loudnessDb: number[] }, time: number) {
  const frame = Math.round(time * 250);
  return { f0Hz: curves.f0Hz[frame], loudnessDb: curves.loudnessDb[frame] };
}
const hz = (pitch: number) => Math.round(midiToHz(pitch) * 100) / 100;
/** The top of the range, rounded down so it is still inside. */
const TOP_HZ = Math.floor(midiToHz(VOICE.highestNote) * 100) / 100;

describe('progressAt', () => {
  const shape = { seconds: 1, progress: [0, 0.8, 1] };

  it.each([
    [0, 0],
    [0.25, 0.4],
    [0.5, 0.8],
    [0.75, 0.9],
    [1, 1],
    [2, 1],
  ])('after %ds is %d', (elapsed, progress) => {
    expect(progressAt(shape, elapsed)).toBeCloseTo(progress);
  });
});

describe('fitRange', () => {
  const fit = (notes: Note[], bends: Bend[] = []) => fitRange({ notes, bends }, VOICE);

  it('leaves notes in range alone, including the edges', () => {
    expect(fit([at(0, 1, 40), at(1, 2, 64)])).toEqual({
      notes: [at(0, 1, 40), at(1, 2, 64)],
      moved: 0,
      clamped: 0,
    });
  });

  it.each([
    [39, 51],
    [28, 40],
    [20, 44],
    [65, 53],
    [76, 64],
    [100, 64],
  ])('moves %d by the fewest octaves, to %d', (pitch, fitted) => {
    const { notes, moved, clamped } = fit([at(0, 1, pitch)]);

    expect(notes.map((note) => note.pitch)).toEqual([fitted]);
    expect([moved, clamped]).toEqual([1, 0]);
  });

  it('moves the notes of a slide together, and counts each', () => {
    const { notes, moved } = fit([
      at(0, 1, 50),
      at(1, 2, 62, { legato: true }),
      at(2, 3, 67, { legato: true }),
      at(4, 5, 60),
    ]);

    expect(notes.map((note) => note.pitch)).toEqual([38, 50, 55, 60]);
    expect(moved).toBe(3);
  });

  it('counts the bends a note sounds, not the ones before or after it', () => {
    const bends = [
      { time: 0, semitones: -12 },
      { time: 1, semitones: 0 },
      { time: 1.5, semitones: 4 },
      { time: 3, semitones: 12 },
    ];

    expect(fit([at(1, 2, 62), at(3, 4, 30)], bends).notes.map((note) => note.pitch)).toEqual([
      50, 30,
    ]);
  });

  it('counts a bend down, and not one that lands as the note ends', () => {
    const bends = [
      { time: 0.5, semitones: -4 },
      { time: 1, semitones: 0 },
      { time: 3, semitones: 8 },
    ];

    expect(fit([at(0, 1, 42), at(2, 3, 60)], bends).notes.map((note) => note.pitch)).toEqual([
      54, 60,
    ]);
  });

  it('centres a slide too wide for the range and reports it clamped', () => {
    const { notes, moved, clamped } = fit([at(0, 1, 70), at(1, 2, 100, { legato: true })]);

    expect(notes.map((note) => note.pitch)).toEqual([34, 64]);
    expect([moved, clamped]).toEqual([2, 1]);
  });

  it('leaves a wide slide where it is when that is already as centred as it can be', () => {
    const { notes, moved, clamped } = fit([at(0, 1, 36), at(1, 2, 68, { legato: true })]);

    expect(notes.map((note) => note.pitch)).toEqual([36, 68]);
    expect([moved, clamped]).toEqual([0, 2]);
  });
});

describe('perform', () => {
  it('lasts until the last note has died away', () => {
    const { f0Hz, loudnessDb } = perform(melody([at(0, 1, 57)]), VOICE);

    expect(f0Hz).toHaveLength(276);
    expect(loudnessDb).toHaveLength(276);
    expect(loudnessDb.at(-1)).toBe(-80);
  });

  it('never runs past the longest melody the model takes', () => {
    expect(perform(melody([at(0, 70, 57)]), VOICE).f0Hz).toHaveLength(MAX_FRAMES);
    expect(perform(melody([at(0, 30, 57), at(65, 70, 57)]), VOICE).loudnessDb).toHaveLength(
      MAX_FRAMES,
    );
  });

  it('dies away within the limit when a note runs to it', () => {
    const { loudnessDb } = perform(melody([at(0, 60, 57), at(59.97, 61, 57)]), VOICE);

    expect(loudnessDb.at(-1)).toBe(-80);
    expect(loudnessDb[Math.round(59.8 * 250)]).toBe(-10);
  });

  it('reads a melody packed with bends and expression changes a few times, not once a frame', () => {
    // Counting reads rather than timing keeps the test the same on every machine.
    let reads = 0;
    const counted = <T extends object>(items: T[]) =>
      new Proxy(items, {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) reads += 1;
          return Reflect.get(target, key, receiver) as unknown;
        },
      });
    const count = 20_000;
    const changes = Array.from({ length: count }, (_, index) => index * (44 / count));
    const bends = counted(changes.map((time, index) => ({ time, semitones: index % 2 })));
    const expression = counted(changes.map((time, index) => ({ time, value: index % 128 })));
    perform(melody([at(0, 44, 57)], { bends, expression }), VOICE);

    // About 11,000 frames: a search per frame is under a million reads, a scan per frame 100 million.
    expect(reads).toBeLessThan(1_000_000);
  });

  it('refuses a melody with no notes', () => {
    expect(() => perform(melody([]), VOICE)).toThrow(
      new MidiError('The file has no melody notes.'),
    );
  });

  it('plays a note at its pitch, rising through the attack and falling through the release', () => {
    const curves = perform(melody([at(0.5, 1.5, 57)]), VOICE);

    expect(sample(curves, 0)).toEqual({ f0Hz: 220, loudnessDb: -80 });
    expect(sample(curves, 0.5)).toEqual({ f0Hz: 220, loudnessDb: -80 });
    expect(sample(curves, 0.52)).toEqual({ f0Hz: 220, loudnessDb: -45 });
    expect(sample(curves, 1)).toEqual({ f0Hz: 220, loudnessDb: -10 });
    expect(sample(curves, 1.56)).toEqual({ f0Hz: 220, loudnessDb: -52 });
    expect(sample(curves, 1.6)).toEqual({ f0Hz: 220, loudnessDb: -80 });
  });

  it('sets the level from velocity within the loudness range', () => {
    const level = (velocity: number) =>
      sample(perform(melody([at(0, 1, 57, { velocity })]), VOICE), 0.5).loudnessDb;

    expect(level(127)).toBe(-10);
    expect(level(1)).toBeCloseTo(-39.76, 2);
    expect(level(64)).toBeCloseTo(-24.88, 2);
  });

  it('scales the level by channel volume and expression as they change', () => {
    const curves = perform(
      melody([at(0, 2, 57)], {
        volume: [{ time: 0, value: 127 }],
        expression: [
          { time: 0, value: 127 },
          { time: 1, value: 0 },
        ],
      }),
      VOICE,
    );
    const quiet = perform(melody([at(0, 1, 57)], { volume: [{ time: 0, value: 0 }] }), VOICE);

    expect(sample(curves, 0.5).loudnessDb).toBe(-10);
    expect(sample(curves, 1.5).loudnessDb).toBe(-40);
    expect(sample(quiet, 0.5).loudnessDb).toBe(-40);
  });

  it('slides between legato notes without a break in the sound', () => {
    const curves = perform(
      melody([at(0, 1, 57), at(1, 2, 59, { legato: true, velocity: 1 })]),
      VOICE,
    );

    expect(sample(curves, 1)).toEqual({ f0Hz: 220, loudnessDb: -10 });
    expect(sample(curves, 1.04)).toEqual({
      f0Hz: hz(58),
      loudnessDb: expect.closeTo(-24.88, 2) as number,
    });
    expect(sample(curves, 1.08)).toEqual({
      f0Hz: hz(59),
      loudnessDb: expect.closeTo(-39.76, 2) as number,
    });
  });

  it('leaves a gap before a tongued note, even a repeat that touches the last', () => {
    const curves = perform(melody([at(0, 1, 57), at(1, 2, 57)]), VOICE);

    expect(sample(curves, 0.96).loudnessDb).toBe(-10);
    expect(sample(curves, 0.996).loudnessDb).toBe(-28.2);
    expect(sample(curves, 1).loudnessDb).toBe(-28.2);
    expect(sample(curves, 1.02).loudnessDb).toBe(-19.1);
    expect(sample(curves, 1.04).loudnessDb).toBe(-10);
  });

  it('keeps at least the first half of a note too short for the gap', () => {
    const curves = perform(melody([at(0, 0.04, 57), at(0.04, 1, 59)]), VOICE);

    expect(sample(curves, 0.016).loudnessDb).toBe(-52);
    expect(sample(curves, 0.02).loudnessDb).toBe(-45);
    expect(sample(curves, 0.032).loudnessDb).toBe(-49.2);
  });

  it('holds the pitch through a rest, then shapes the change as tongued', () => {
    const curves = perform(melody([at(0, 1, 57), at(2, 3, 61)]), VOICE);

    expect(sample(curves, 1.5)).toEqual({ f0Hz: 220, loudnessDb: -80 });
    expect(sample(curves, 2.008).f0Hz).toBe(hz(58.6));
    expect(sample(curves, 2.02).f0Hz).toBe(hz(61));
  });

  it('follows bends while a note sounds, but not one that comes with its end', () => {
    const bends = [
      { time: 0.5, semitones: 2 },
      { time: 1, semitones: 0 },
    ];
    const curves = perform(melody([at(0, 1, 57)], { bends }), VOICE);

    expect(sample(curves, 0.4).f0Hz).toBe(220);
    expect(sample(curves, 0.6).f0Hz).toBe(hz(59));
    expect(sample(curves, 1.05).f0Hz).toBe(hz(59));
  });

  it('starts from the bend in force at the first note', () => {
    const bends = [{ time: 0, semitones: -1 }];

    expect(perform(melody([at(1, 2, 57)], { bends }), VOICE).f0Hz[0]).toBe(hz(56));
  });

  it('moves notes into range and reports them', () => {
    const { f0Hz, notesMoved, notesClamped } = perform(melody([at(0, 1, 76)]), VOICE);

    expect(f0Hz[100]).toBe(TOP_HZ);
    expect([notesMoved, notesClamped]).toEqual([1, 0]);
  });

  it('holds shapes that overshoot inside the range and the loudness', () => {
    const overshoot = { seconds: 0.04, progress: [0, 3, 1] };
    const voice = {
      ...VOICE,
      attack: overshoot,
      transitions: { ...VOICE.transitions, slurred: overshoot },
    };
    const curves = perform(melody([at(0, 1, 60), at(1, 2, 64, { legato: true })]), voice);

    expect(Math.max(...curves.f0Hz)).toBe(TOP_HZ);
    expect(Math.max(...curves.loudnessDb)).toBe(-10);
  });

  it('never leaves the voice range or the loudness range, whatever the melody', () => {
    const noteArbitrary = fc.record({
      length: fc.double({ min: 0.001, max: 2, noNaN: true }),
      gap: fc.double({ min: -1, max: 1, noNaN: true }),
      pitch: fc.integer({ min: 0, max: 127 }),
      velocity: fc.integer({ min: 1, max: 127 }),
      legato: fc.boolean(),
    });
    const bendArbitrary = fc.record({
      time: fc.double({ min: 0, max: 20, noNaN: true }),
      semitones: fc.double({ min: -24, max: 24, noNaN: true }),
    });

    fc.assert(
      fc.property(
        fc.array(noteArbitrary, { minLength: 1, maxLength: 20 }),
        fc.array(bendArbitrary, { maxLength: 10 }),
        (specs, bends) => {
          let time = 0;
          const notes = specs.map(({ length, gap, ...rest }, index) => {
            const start = index === 0 ? 0 : Math.max(time, time + gap);
            time = start + length;
            return { start, end: time, ...rest, legato: index > 0 && rest.legato };
          });
          const sorted = [...bends].sort((a, b) => a.time - b.time);
          const curves = perform(melody(notes, { bends: sorted }), VOICE);

          const pitches = curves.f0Hz;
          expect(Math.min(...pitches)).toBeGreaterThanOrEqual(hz(VOICE.lowestNote));
          expect(Math.max(...pitches)).toBeLessThanOrEqual(hz(VOICE.highestNote));
          expect(Math.min(...curves.loudnessDb)).toBeGreaterThanOrEqual(VOICE.silenceDb);
          expect(Math.max(...curves.loudnessDb)).toBeLessThanOrEqual(VOICE.loudnessDb.max);
          expect(curves.notesMoved).toBeLessThanOrEqual(notes.length);
          expect(curves.notesClamped).toBeLessThanOrEqual(notes.length);
        },
      ),
    );
  });
});
