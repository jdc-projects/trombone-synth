/**
 * Tunes written once in a small subset of LilyPond, so the printed part is the source of the MIDI
 * and the click track. Pitches are absolute (`c` is C3), durations carry over as in LilyPond.
 */
import { createHash } from 'node:crypto';

import { encodeWav } from '@trombone-synth/performance';
import {
  bend,
  bendRange,
  midiFile,
  note,
  tempo,
  TICKS_PER_BEAT,
  type At,
} from '@trombone-synth/performance/writing';

export interface Tune {
  id: string;
  title: string;
  /** Shown on the part, for example "Original" or "Traditional". */
  composer: string;
  /** LilyPond key, for example `f \major`. */
  key: string;
  beatsPerBar: number;
  bpm: number;
  /** Words above the tempo, for example "Gently". */
  character: string;
  music: string;
}

export type Dynamic = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';

/** A note or rest in beats (quarter notes). */
export interface Event {
  pitch: number | null;
  start: number;
  beats: number;
  staccato: boolean;
  accent: boolean;
  tenuto: boolean;
  /** Slurred into the next note. */
  slurred: boolean;
  /** Slides into the next note. */
  glissando: boolean;
  dynamic: Dynamic;
}

export class ScoreError extends Error {}

const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const C3 = 48;
const TOKEN =
  /(?<note>[a-gr](?:is|es)*[,']*)(?<length>(?:16|1|2|4|8)\.*)?|(?<post>-[.>-]|\\glissando|\(|\)|\\(?:pp|p|mp|mf|f|ff)(?![a-z]))|(?<bar>\|)|(?<breath>\\breathe)|(?<space>\s+)/y;

function pitchOf(name: string): number | null {
  if (name === 'r') return null;
  const [letter = 'c', ...rest] = name;
  const suffix = rest.join('');
  const accidentals = suffix.match(/is|es/g) ?? [];
  const octaves = (suffix.match(/'/g)?.length ?? 0) - (suffix.match(/,/g)?.length ?? 0);
  const alteration = accidentals.reduce((sum, mark) => sum + (mark === 'is' ? 1 : -1), 0);
  return C3 + (STEPS[letter] ?? 0) + alteration + 12 * octaves;
}

function beatsOf(length: string): number {
  const dots = length.replace(/\d/g, '').length;
  return (4 / Number(length.replace(/\./g, ''))) * (2 - 0.5 ** dots);
}

const MARKS: Partial<Record<string, 'staccato' | 'accent' | 'tenuto' | 'glissando'>> = {
  '-.': 'staccato',
  '->': 'accent',
  '--': 'tenuto',
  '\\glissando': 'glissando',
};

/** Read the music into events, checking that every bar is full. */
export function parseMusic(music: string, beatsPerBar: number): Event[] {
  const events: Event[] = [];
  let length = '4';
  let dynamic: Dynamic = 'mf';
  let inSlur = false;
  let barStart = 0;
  let time = 0;

  const attach = (post: string) => {
    const last = events.at(-1);
    if (!last || last.pitch === null) throw new ScoreError(`${post} must follow a note`);
    const mark = MARKS[post];
    if (mark) last[mark] = true;
    else if (post === '(' || post === ')') last.slurred = inSlur = post === '(';
    else last.dynamic = dynamic = post.slice(1) as Dynamic;
  };
  const breathe = () => {
    if (inSlur) throw new ScoreError('A breath cannot break a slur');
  };
  const bar = () => {
    // Bar checks are optional, so a check may follow several bars.
    if (time === barStart || (time - barStart) % beatsPerBar !== 0) {
      throw new ScoreError(`The bar ending at beat ${String(time)} is not full`);
    }
    barStart = time;
  };

  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < music.length) {
    const at = TOKEN.lastIndex;
    const groups = TOKEN.exec(music)?.groups;
    if (!groups) throw new ScoreError(`Cannot read "${music.slice(at, at + 12)}"`);
    if (groups.note) {
      length = groups.length ?? length;
      const beats = beatsOf(length);
      const flags = { staccato: false, accent: false, tenuto: false, glissando: false };
      events.push({
        pitch: pitchOf(groups.note),
        start: time,
        beats,
        dynamic,
        ...flags,
        slurred: inSlur,
      });
      time += beats;
    } else if (groups.post) attach(groups.post);
    else if (groups.bar) bar();
    else if (groups.breath) breathe();
  }
  if (time !== barStart) bar();
  return events;
}

const VELOCITY: Record<Dynamic, number> = { pp: 40, p: 55, mp: 70, mf: 85, f: 100, ff: 115 };
const ACCENT = 15;
const TROMBONE_PROGRAM = 57; // General MIDI 58, zero-based
const BEND_RANGE = 12;
const MAX_BEND = 8191;
const BEND_STEPS_PER_BEAT = 48;
const LEGATO_OVERLAP = 1 / 8;
const SLIDE_BEATS = 1;

/** How long a note sounds, in beats, from its articulation. */
function sounding(event: Event): number {
  if (event.slurred) return event.beats + LEGATO_OVERLAP;
  if (event.staccato) return event.beats / 2;
  if (event.tenuto) return event.beats * 0.97;
  return event.beats * 0.9;
}

/** A glissando bends the first note into the second over the end of the first. */
function slide(from: Event, to: Event): At[] {
  const semitones = (to.pitch ?? 0) - (from.pitch ?? 0);
  if (Math.abs(semitones) > BEND_RANGE) throw new ScoreError('A glissando is wider than an octave');
  const beats = Math.min(SLIDE_BEATS, from.beats / 2);
  const steps = Math.round(beats * BEND_STEPS_PER_BEAT);
  return Array.from({ length: steps + 1 }, (_, step) =>
    bend(
      Math.round((to.start - beats + (beats * step) / steps) * TICKS_PER_BEAT),
      Math.round(((semitones * step) / steps / BEND_RANGE) * MAX_BEND),
    ),
  );
}

function notes(events: Event[]): At[] {
  const midi: At[] = [];
  const ticks = (beats: number) => Math.round(beats * TICKS_PER_BEAT);
  for (let index = 0; index < events.length; index += 1) {
    const first = events[index];
    if (first?.pitch == null) continue;
    let last = first;
    // A slide is one note, bent, so it sounds continuous in every source.
    while (last.glissando) {
      const next = events[index + 1];
      if (next?.pitch == null) throw new ScoreError('A glissando has no note to slide to');
      midi.push(...slide(last, next));
      last = next;
      index += 1;
    }
    const end = last.start + sounding(last);
    const velocity = Math.min(127, VELOCITY[first.dynamic] + (first.accent ? ACCENT : 0));
    midi.push(
      ...note(ticks(first.start), ticks(end) - ticks(first.start), first.pitch, 0, velocity),
    );
    // Back to centre before a slurred next note starts, so it is not bent too.
    if (last !== first) midi.push(bend(ticks(Math.min(end, last.start + last.beats)), 0));
  }
  return midi;
}

export function tuneMidi(tune: Tune): Uint8Array {
  const header: At[] = [
    { at: 0, deltaTime: 0, meta: true, type: 'trackName', text: tune.title },
    tempo(0, Math.round(60_000_000 / tune.bpm)),
    { at: 0, deltaTime: 0, type: 'programChange', channel: 0, programNumber: TROMBONE_PROGRAM },
    ...bendRange(0, BEND_RANGE),
    bend(0, 0),
  ];
  return midiFile([[...header, ...notes(parseMusic(tune.music, tune.beatsPerBar))]]);
}

export const LILYPOND_VERSION = '2.26.0';
const BARS_PER_LINE = 4;

/** The part without its fingerprint. */
function engraving(tune: Tune): string {
  const bars = tune.music.split('|').filter((bar) => bar.trim()).length;
  return `\\version "${LILYPOND_VERSION}"

#(set-global-staff-size 24)

\\header {
  title = "${tune.title}"
  subtitle = "Trombone Synth test tune"
  composer = "${tune.composer}"
  tagline = ##f
}

\\paper {
  #(set-paper-size "a4")
  system-count = ${String(Math.ceil(bars / BARS_PER_LINE))}
}

\\score {
  \\new Staff \\with { instrumentName = "Trombone" } {
    \\override Glissando.thickness = 3
    \\clef bass
    \\key ${tune.key}
    \\time ${String(tune.beatsPerBar)}/4
    \\tempo "${tune.character}" 4 = ${String(tune.bpm)}
    ${tune.music.trim().replace(/\n\s*/g, '\n    ')}
    \\bar "|."
  }
  \\layout {}
}
`;
}

/** A fingerprint of the part, written into the PDF's keywords to show which source it came from. */
export const fingerprint = (tune: Tune): string =>
  createHash('sha256').update(engraving(tune)).digest('hex').slice(0, 16);

export function tunePart(tune: Tune): string {
  return engraving(tune).replace(
    '  tagline',
    `  keywords = "source ${fingerprint(tune)}"\n  tagline`,
  );
}

const CLICK_RATE = 24_000;
const CLICK_SECONDS = 0.03;

/** A click on every beat: one bar to count in, then the whole tune. Downbeats are higher. */
export function clickTrack(tune: Tune): Uint8Array {
  const events = parseMusic(tune.music, tune.beatsPerBar);
  const last = events.at(-1);
  const beats = tune.beatsPerBar + (last ? last.start + last.beats : 0);
  const secondsPerBeat = 60 / tune.bpm;
  const samples = new Float32Array(Math.ceil(beats * secondsPerBeat * CLICK_RATE));
  const clickLength = Math.round(CLICK_SECONDS * CLICK_RATE);
  for (let beat = 0; beat < beats; beat += 1) {
    const offset = Math.round(beat * secondsPerBeat * CLICK_RATE);
    const hz = beat % tune.beatsPerBar === 0 ? 1600 : 1000;
    for (let i = 0; i < clickLength && offset + i < samples.length; i += 1) {
      const decay = 1 - i / clickLength;
      samples[offset + i] = 0.6 * decay * decay * Math.sin((2 * Math.PI * hz * i) / CLICK_RATE);
    }
  }
  return new Uint8Array(encodeWav(samples, CLICK_RATE));
}
