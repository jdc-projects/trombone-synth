import { describe, expect, it } from 'vitest';

import { bendAt, levelAt, MidiError, oneAtATime, parseMelody, type Note } from './melody.ts';
import {
  bend,
  bendRange,
  cc,
  midiFile,
  note,
  noteOff,
  noteOn,
  tempo,
  TICKS_PER_BEAT as BEAT,
} from './writing.ts';

// At the default 120 bpm a beat lasts half a second.
const parse = (...tracks: Parameters<typeof midiFile>[0]) => parseMelody(midiFile(tracks));

/** Rewrite the header's division as 25 fps, 40 ticks per frame. */
function timecode(bytes: Uint8Array): Uint8Array {
  const copy = Uint8Array.from(bytes);
  copy.set([0xe7, 0x28], 12);
  return copy;
}

describe('parseMelody', () => {
  it('reads notes in seconds', () => {
    const { notes, duration } = parse([...note(0, BEAT, 60), ...note(BEAT, 2 * BEAT, 62)]);

    expect(notes).toEqual([
      { start: 0, end: 0.5, pitch: 60, velocity: 100, legato: false },
      { start: 0.5, end: 1.5, pitch: 62, velocity: 100, legato: false },
    ]);
    expect(duration).toBe(1.5);
  });

  it('follows tempo changes, wherever they are', () => {
    const { notes } = parse(
      [tempo(0, 1_000_000), tempo(BEAT, 250_000)],
      [...note(0, BEAT, 60), ...note(BEAT, 2 * BEAT, 62)],
    );

    expect(notes.map(({ start, end }) => [start, end])).toEqual([
      [0, 1],
      [1, 1.5],
    ]);
  });

  it('treats a note-on with no velocity as a note-off', () => {
    const { notes } = parse([noteOn(0, 60), noteOn(BEAT, 60, 0, 0), ...note(2 * BEAT, BEAT, 62)]);

    expect(notes.map(({ pitch, end }) => [pitch, end])).toEqual([
      [60, 0.5],
      [62, 1.5],
    ]);
  });

  it('ignores release velocity on note-offs', () => {
    const { notes } = parse([noteOn(0, 60), noteOff(BEAT, 60, 0, 64), ...note(2 * BEAT, BEAT, 62)]);

    expect(notes.map(({ pitch, end }) => [pitch, end])).toEqual([
      [60, 0.5],
      [62, 1.5],
    ]);
  });

  it('reads events from every track in time order', () => {
    const { bends } = parse(
      [...note(0, 4 * BEAT, 60), ...bendRange(BEAT, 12)],
      [bend(0, 4096), bend(2 * BEAT, 4096)],
    );

    expect(bends.map(({ semitones }) => semitones)).toEqual([1, 6]);
  });

  it('ends a note that is never released with the file', () => {
    const { notes } = parse([noteOn(0, 60), ...note(2 * BEAT, BEAT, 64)]);

    expect(notes.map(({ end }) => end)).toEqual([1, 1.5]);
  });

  it('ends an unreleased last note at the last event of any kind', () => {
    const { notes, duration } = parse(
      [...note(0, BEAT, 60), noteOn(BEAT, 62)],
      [tempo(4 * BEAT, 500_000)],
    );

    expect(notes.map(({ pitch, end }) => [pitch, end])).toEqual([
      [60, 0.5],
      [62, 2],
    ]);
    expect(duration).toBe(2);
  });

  it('pairs repeated notes of the same pitch in order', () => {
    const { notes } = parse([...note(0, BEAT, 60, 0, 80), ...note(2 * BEAT, BEAT, 60, 0, 90)]);

    expect(notes.map(({ start, velocity }) => [start, velocity])).toEqual([
      [0, 80],
      [1, 90],
    ]);
  });

  it('ignores note-offs with nothing sounding and zero-length notes', () => {
    const { notes } = parse([noteOff(0, 67), ...note(BEAT, 0, 62), ...note(BEAT, BEAT, 60)]);

    expect(notes.map(({ pitch }) => pitch)).toEqual([60]);
  });

  it('takes the first channel to play, skipping percussion', () => {
    const { notes } = parse(note(0, BEAT, 36, 9), note(BEAT, BEAT, 50, 3), [
      ...note(2 * BEAT, BEAT, 70, 1),
      bend(2 * BEAT, 8191, 1),
    ]);

    expect(notes.map(({ pitch }) => pitch)).toEqual([50]);
  });

  it('only applies bends and range changes from the melody channel', () => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      ...bendRange(0, 12, 0, 2),
      bend(BEAT, 4096, 2),
      bend(BEAT, 4096),
    ]);

    expect(bends).toEqual([{ time: 0.5, semitones: 1 }]);
  });

  it('uses ±2 semitones when no bend range is declared', () => {
    const { bends } = parse([...note(0, 4 * BEAT, 60), bend(0, -8192), bend(BEAT, 4096)]);

    expect(bends).toEqual([
      { time: 0, semitones: -2 },
      { time: 0.5, semitones: 1 },
    ]);
  });

  it('uses the declared bend range, including cents, from where it is declared', () => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      bend(0, 4096),
      ...bendRange(BEAT, 12, 50),
      bend(2 * BEAT, 4096),
    ]);

    expect(bends.map(({ semitones }) => semitones)).toEqual([1, 6.25]);
  });

  it.each([
    ['fine tuning (RPN 1)', 0, 1],
    ['coarse tuning (RPN 2)', 0, 2],
    ['no parameter (RPN null)', 127, 127],
    ['a half-selected parameter', 127, 0],
  ])('ignores data entry for %s', (_, msb, lsb) => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      cc(0, 101, msb),
      cc(0, 100, lsb),
      cc(0, 6, 24),
      cc(0, 38, 50),
      bend(BEAT, 4096),
    ]);

    expect(bends.map(({ semitones }) => semitones)).toEqual([1]);
  });

  it('reads the cents of the range whichever data byte comes first', () => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      cc(0, 101, 0),
      cc(0, 100, 0),
      cc(0, 38, 50),
      cc(0, 6, 12),
      bend(BEAT, 4096),
    ]);

    expect(bends.map(({ semitones }) => semitones)).toEqual([6.25]);
  });

  it.each([
    ['an NRPN is selected', [cc(0, 99, 1), cc(0, 98, 8)]],
    ['only the NRPN MSB is sent', [cc(0, 99, 1)]],
    ['only the NRPN LSB is sent', [cc(0, 98, 8)]],
    ['all controllers are reset', [cc(0, 121, 0)]],
  ])('stops changing the range once %s', (_, deselect) => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      ...bendRange(0, 12),
      ...deselect,
      cc(0, 6, 64),
      bend(BEAT, 4096),
    ]);

    expect(bends.map(({ semitones }) => semitones)).toEqual([6]);
  });

  it('leaves the declared range alone for other controllers', () => {
    const { bends } = parse([
      ...note(0, 4 * BEAT, 60),
      ...bendRange(0, 12),
      cc(0, 7, 100),
      cc(0, 11, 90),
      bend(BEAT, 4096),
    ]);

    expect(bends.map(({ semitones }) => semitones)).toEqual([6]);
  });

  it('reads channel volume and expression from the melody channel', () => {
    const { volume, expression } = parse([
      ...note(0, 4 * BEAT, 60),
      cc(0, 7, 100),
      cc(BEAT, 11, 90),
      cc(BEAT, 7, 30, 2),
      cc(BEAT, 10, 64),
    ]);

    expect(volume).toEqual([{ time: 0, value: 100 }]);
    expect(expression).toEqual([{ time: 0.5, value: 90 }]);
  });

  it('restores full expression, not volume, when all controllers are reset', () => {
    const { volume, expression } = parse([
      ...note(0, 4 * BEAT, 60),
      cc(0, 7, 100),
      cc(0, 11, 90),
      cc(BEAT, 121, 0),
    ]);

    expect(volume).toEqual([{ time: 0, value: 100 }]);
    expect(expression).toEqual([
      { time: 0, value: 90 },
      { time: 0.5, value: 127 },
    ]);
  });

  it('records no expression or bend for a reset when none was set', () => {
    const { expression, bends } = parse([...note(0, BEAT, 60), cc(0, 121, 0)]);

    expect([expression, bends]).toEqual([[], []]);
  });

  it('centres the bend when all controllers are reset', () => {
    const { bends } = parse([...note(0, 4 * BEAT, 60), bend(0, 4096), cc(BEAT, 121, 0)]);

    expect(bends).toEqual([
      { time: 0, semitones: 1 },
      { time: 0.5, semitones: 0 },
    ]);
  });

  it('keeps the bytes of an unreadable file out of its message', () => {
    expect(() => parseMelody(new TextEncoder().encode('<script>'))).toThrow(
      new MidiError('Not a readable MIDI file.'),
    );
  });

  it('reduces chords and overlaps to one line', () => {
    const { notes } = parse([
      ...note(0, 2 * BEAT, 60),
      ...note(0, BEAT, 64),
      ...note(BEAT, BEAT, 67),
    ]);

    expect(notes.map(({ pitch, start, end, legato }) => [pitch, start, end, legato])).toEqual([
      [64, 0, 0.5, false],
      [67, 0.5, 1, false],
    ]);
  });

  it.each([
    ['garbage', Uint8Array.from([1, 2, 3, 4]), 'Not a readable MIDI file'],
    ['a file with no notes', midiFile([[tempo(0, 500_000)]]), 'no melody notes'],
    ['only percussion', midiFile([note(0, BEAT, 36, 9)]), 'no melody notes'],
    ['timecode timing', timecode(midiFile([note(0, 40, 60)])), 'Timecode-based'],
  ])('rejects %s', (_, bytes, message) => {
    expect(() => parseMelody(bytes)).toThrow(MidiError);
    expect(() => parseMelody(bytes)).toThrow(message);
  });
});

const at = (start: number, end: number, pitch: number): Note => ({
  start,
  end,
  pitch,
  velocity: 100,
  legato: false,
});

describe('oneAtATime', () => {
  it('keeps the highest of notes starting together', () => {
    expect(oneAtATime([at(0, 1, 60), at(0, 1, 67), at(0, 1, 64)])).toEqual([at(0, 1, 67)]);
  });

  it('lets an overlapping note take over, legato', () => {
    expect(oneAtATime([at(0.5, 2, 62), at(0, 1, 60)])).toEqual([
      at(0, 0.5, 60),
      { ...at(0.5, 2, 62), legato: true },
    ]);
  });

  it('cuts a held note short rather than resuming it', () => {
    expect(oneAtATime([at(0, 2, 60), at(0.5, 1, 64)])).toEqual([
      at(0, 0.5, 60),
      { ...at(0.5, 1, 64), legato: true },
    ]);
  });

  it('re-tongues an overlapping repeat of the same pitch', () => {
    expect(oneAtATime([at(0, 1, 60), at(0.5, 2, 60)])).toEqual([at(0, 0.5, 60), at(0.5, 2, 60)]);
  });

  it('leaves touching notes detached', () => {
    expect(oneAtATime([at(0, 1, 60), at(1, 2, 62)])).toEqual([at(0, 1, 60), at(1, 2, 62)]);
  });

  it('does not change its input', () => {
    const notes = [at(0, 1, 60), at(0.5, 2, 62)];

    oneAtATime(notes);

    expect(notes).toEqual([at(0, 1, 60), at(0.5, 2, 62)]);
  });
});

describe('bendAt', () => {
  const bends = [
    { time: 1, semitones: 2 },
    { time: 2, semitones: -1 },
  ];

  it.each([
    [0.5, 0],
    [1, 2],
    [1.5, 2],
    [3, -1],
  ])('at %ds is %d semitones', (time, semitones) => {
    expect(bendAt(bends, time)).toBe(semitones);
  });
});

describe('levelAt', () => {
  const levels = [
    { time: 1, value: 127 },
    { time: 2, value: 0 },
  ];

  it.each([
    [0.5, 1],
    [1, 1],
    [2, 0],
  ])('at %ds is %d of full', (time, fraction) => {
    expect(levelAt(levels, time)).toBe(fraction);
  });

  it('is full when never set', () => {
    expect(levelAt([], 0)).toBe(1);
  });
});
