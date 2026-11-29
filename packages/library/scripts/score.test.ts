import { parseMelody } from '@trombone-synth/performance';
import { describe, expect, it } from 'vitest';

import { clickTrack, parseMusic, ScoreError, tuneMidi, tunePart, type Tune } from './score.ts';

const tune = (music: string, bpm = 120): Tune => ({
  id: 'test',
  title: 'Test',
  composer: 'Nobody',
  key: 'c \\major',
  beatsPerBar: 4,
  bpm,
  character: 'Steady',
  music,
});

// At 120 bpm a beat lasts half a second.
const melody = (music: string) => parseMelody(tuneMidi(tune(music)));

describe('parseMusic', () => {
  it('reads absolute pitches with accidentals and octave marks', () => {
    const pitches = parseMusic("c bes, fis' ees''", 4).map(({ pitch }) => pitch);

    expect(pitches).toEqual([48, 46, 66, 75]);
  });

  it('carries durations forward and reads dots', () => {
    const events = parseMusic('c2 d e8 f4. r4 g16 a8.', 4);

    expect(events.map(({ beats }) => beats)).toEqual([2, 2, 0.5, 1.5, 1, 0.25, 0.75]);
    expect(events.map(({ start }) => start)).toEqual([0, 2, 4, 4.5, 6, 7, 7.25]);
  });

  it('marks slurs on every note but the last', () => {
    const events = parseMusic('c( d e) f', 4);

    expect(events.map(({ slurred }) => slurred)).toEqual([true, true, false, false]);
  });

  it('keeps a dynamic until the next one', () => {
    const events = parseMusic('c\\p d e\\f f', 4);

    expect(events.map(({ dynamic }) => dynamic)).toEqual(['p', 'p', 'f', 'f']);
  });

  it.each([
    ['a short bar', 'c d e | f'],
    ['an unfinished last bar', 'c d e f | g'],
    ['an articulation with no note', '-. c d e f'],
    ['an articulation on a rest', 'c d e r->'],
    ['something else', 'c d e \\fermata f'],
    ['a breath inside a slur', 'c( d \\breathe e) f'],
  ])('rejects %s', (_, music) => {
    expect(() => parseMusic(music, 4)).toThrow(ScoreError);
  });
});

describe('tuneMidi', () => {
  it('plays notes for most of their length, staccato for half and tenuto for nearly all', () => {
    const { notes } = melody('c c-. c-- r');
    const lengths = notes.map(({ end, start }) => Math.round((end - start) * 100) / 100);

    expect(lengths).toEqual([0.45, 0.25, 0.49]);
  });

  it('overlaps slurred notes so they are legato', () => {
    const { notes } = melody('c( d) e r');

    expect(notes.map(({ legato }) => legato)).toEqual([false, true, false]);
  });

  it('sets velocity from the dynamic, louder when accented', () => {
    const { notes } = melody('c\\p c-> c\\f c');

    expect(notes.map(({ velocity }) => velocity)).toEqual([55, 70, 100, 100]);
  });

  it('slides with one bent note that reaches the next pitch on its beat', () => {
    const { notes, bends } = melody("c2\\glissando f2 | c'1");
    const reached = bends.find(({ semitones }) => semitones > 4.99);

    expect(notes.map(({ pitch }) => pitch)).toEqual([48, 60]);
    expect(notes[0]?.end).toBeCloseTo(1.9);
    expect(reached?.time).toBeCloseTo(1);
    expect(bends.filter(({ time }) => time < 0.5).every(({ semitones }) => semitones === 0)).toBe(
      true,
    );
    expect(bends.at(-1)).toEqual({ time: 1.9, semitones: 0 });
  });

  it('centres the bend before a slurred note after a slide', () => {
    const { bends } = melody('c2\\glissando f2( | g1)');

    expect(bends.at(-1)).toEqual({ time: 2, semitones: 0 });
  });

  it.each([
    ['nowhere', 'c d e f\\glissando'],
    ['a rest', 'c2\\glissando r2 | f1'],
  ])('rejects a slide into %s', (_, music) => {
    expect(() => tuneMidi(tune(music))).toThrow(ScoreError);
  });
});

describe('tunePart', () => {
  it('prints the music under its fingerprint', () => {
    const part = tunePart(tune("c d e f | g a b c'"));

    expect(part).toContain("c d e f | g a b c'");
    expect(part).toMatch(/keywords = "source [0-9a-f]{16}"/);
    expect(part).toContain('system-count = 1');
  });

  it('changes the fingerprint with the music', () => {
    const fingerprint = (music: string) => /source ([0-9a-f]+)/.exec(tunePart(tune(music)))?.[1];

    expect(fingerprint('c1')).not.toBe(fingerprint('d1'));
  });
});

describe('clickTrack', () => {
  it('counts in one bar, then clicks through the tune', () => {
    const wav = clickTrack(tune('c d e f | g1', 60));
    const view = new DataView(wav.buffer);
    const rate = view.getUint32(24, true);

    expect(view.getUint32(40, true) / 2 / rate).toBe(12);
  });
});
