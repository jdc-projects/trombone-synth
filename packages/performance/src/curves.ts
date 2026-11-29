import {
  FRAME_RATE_HZ,
  MAX_FRAMES,
  type Shape,
  type VoiceManifest,
} from '@trombone-synth/contracts';

import {
  bendAt,
  countAtOrBefore,
  levelAt,
  MidiError,
  type Bend,
  type Melody,
  type Note,
} from './melody.ts';
import { midiToHz } from './pitch.ts';

/** The curves a model plays from, and what was changed to fit the voice. */
export interface Performance {
  f0Hz: number[];
  loudnessDb: number[];
  notesMoved: number;
  notesClamped: number;
}

const OCTAVE = 12;

/** How far through a change is after some time, read linearly between the shape's samples. */
export function progressAt({ seconds, progress }: Shape, elapsed: number): number {
  const position = (Math.min(elapsed, seconds) / seconds) * (progress.length - 1);
  // Each sample counts in proportion to how near it is, so only the two either side count.
  return progress.reduce(
    (sum, value, index) => sum + value * Math.max(0, 1 - Math.abs(position - index)),
    0,
  );
}

/** Lowest and highest pitch a note sounds, in semitones, counting its bends. */
function sounding(note: Note, bends: Bend[]): [number, number] {
  const byTime = (bend: Bend) => bend.time;
  const during = bends
    .slice(countAtOrBefore(bends, byTime, note.start), countAtOrBefore(bends, byTime, note.end))
    .filter(({ time }) => time < note.end);
  const offsets = [bendAt(bends, note.start), ...during.map(({ semitones }) => semitones)];
  return [note.pitch + Math.min(...offsets), note.pitch + Math.max(...offsets)];
}

/** Runs of notes joined by a slide: each legato note joins the one before. */
function slides(notes: Note[]): Note[][] {
  const runs: Note[][] = [];
  for (const note of notes) {
    const run = runs.at(-1);
    if (note.legato && run) run.push(note);
    else runs.push([note]);
  }
  return runs;
}

/**
 * The whole octaves that move a run of notes into the range: the smallest move that fits, or
 * if none fits, the one that centres the run so as little as possible is clamped.
 */
function octaveShift(low: number, high: number, voice: VoiceManifest): number {
  const lowest = Math.ceil((voice.lowestNote - low) / OCTAVE);
  const highest = Math.floor((voice.highestNote - high) / OCTAVE);
  if (lowest <= highest) return Math.min(Math.max(0, lowest), highest) * OCTAVE;
  const centre = (voice.lowestNote + voice.highestNote - low - high) / 2;
  return Math.round(centre / OCTAVE) * OCTAVE;
}

/** Step 4: move notes by octaves into the voice's range, keeping slides together. */
export function fitRange(
  { notes, bends }: Pick<Melody, 'notes' | 'bends'>,
  voice: VoiceManifest,
): { notes: Note[]; moved: number; clamped: number } {
  let moved = 0;
  let clamped = 0;
  const fitted = slides(notes).flatMap((run) => {
    const spans = run.map((note) => sounding(note, bends));
    const low = Math.min(...spans.map(([bottom]) => bottom));
    const high = Math.max(...spans.map(([, top]) => top));
    const shift = octaveShift(low, high, voice);
    if (shift !== 0) moved += run.length;
    clamped += spans.filter(
      ([bottom, top]) => bottom + shift < voice.lowestNote || top + shift > voice.highestNote,
    ).length;
    return run.map((note) => ({ ...note, pitch: note.pitch + shift }));
  });
  return { notes: fitted, moved, clamped };
}

/**
 * When a note's sound starts to fall away: at its end, or before a tongued note early enough to
 * leave the voice's gap, though never in the first half of the time before the next note.
 */
function releaseTime(note: Note, next: Note | undefined, voice: VoiceManifest): number {
  if (!next) return note.end;
  if (next.legato) return next.start;
  const gap = next.start - voice.transitions.tongued.gapSeconds;
  return Math.max(Math.min(note.end, gap), (note.start + next.start) / 2);
}

const frameOf = (time: number) => Math.ceil(time * FRAME_RATE_HZ);
const timeOf = (frame: number) => frame / FRAME_RATE_HZ;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const round = (value: number) => Math.round(value * 100) / 100;
/** The time of the last frame a model takes. */
const LAST_TIME = (MAX_FRAMES - 1) / FRAME_RATE_HZ;

interface Span {
  note: Note;
  first: number;
  last: number;
  release: number;
}

/**
 * Each note's frames, from its first frame up to the next note's. A melody that runs to the limit
 * releases early enough to die away within it, and notes starting later than that are left out.
 */
function spans(notes: Note[], voice: VoiceManifest, frames: number): Span[] {
  const latest = LAST_TIME - voice.release.seconds;
  const heard = notes.filter((note) => note.start < latest);
  return heard.map((note, index) => {
    const next = heard[index + 1];
    const last = next ? Math.min(frameOf(next.start), frames) : frames;
    const release = Math.min(releaseTime(note, next, voice), latest);
    return { note, first: frameOf(note.start), last, release };
  });
}

/** Step 6 level: velocity within the voice's loudness range, scaled by volume and expression. */
function levelDb(note: Note, melody: Melody, voice: VoiceManifest, time: number): number {
  const { min, max } = voice.loudnessDb;
  const fraction =
    (note.velocity / 127) * levelAt(melody.volume, time) * levelAt(melody.expression, time);
  return min + (max - min) * fraction;
}

/**
 * Step 5 for pitch: each note moves from wherever the last left it, shaped like a slurred or
 * tongued change, then follows its bends. Before the first note and through every rest it holds.
 */
function pitchCurve(
  spans: Span[],
  bends: Bend[],
  voice: VoiceManifest,
  frames: number,
  opening: Note,
): number[] {
  let held = opening.pitch + bendAt(bends, opening.start);
  const pitch = Array.from({ length: frames }, () => held);
  for (const { note, first, last } of spans) {
    const shape = note.legato ? voice.transitions.slurred : voice.transitions.tongued;
    const from = held;
    for (let frame = first; frame < last; frame += 1) {
      const time = timeOf(frame);
      if (time < note.end) {
        const target = note.pitch + bendAt(bends, time);
        held = from + (target - from) * progressAt(shape, time - note.start);
      }
      pitch[frame] = held;
    }
  }
  // Rounded inwards at the edges, so rounding to 0.01 Hz never steps outside the range.
  const lowest = Math.ceil(midiToHz(voice.lowestNote) * 100) / 100;
  const highest = Math.floor(midiToHz(voice.highestNote) * 100) / 100;
  return pitch.map((value) =>
    clamp(round(midiToHz(clamp(value, voice.lowestNote, voice.highestNote))), lowest, highest),
  );
}

/**
 * Step 6: each note rises from wherever the last left it, through the attack (or the slur), to
 * its level, and from its release time falls through the release towards silence.
 */
function loudnessCurve(
  spans: Span[],
  melody: Melody,
  voice: VoiceManifest,
  frames: number,
): number[] {
  const loudness = Array.from({ length: frames }, () => voice.silenceDb);
  for (const { note, first, last, release } of spans) {
    const shape = note.legato ? voice.transitions.slurred : voice.attack;
    const from = loudness[first - 1] ?? voice.silenceDb;
    const rising = (time: number) =>
      from + (levelDb(note, melody, voice, time) - from) * progressAt(shape, time - note.start);
    const peak = rising(release);
    const falling = (time: number) =>
      peak + (voice.silenceDb - peak) * progressAt(voice.release, time - release);
    for (let frame = first; frame < last; frame += 1) {
      const time = timeOf(frame);
      loudness[frame] = time < release ? rising(time) : falling(time);
    }
  }
  return loudness.map((value) => clamp(value, voice.silenceDb, voice.loudnessDb.max));
}

/** Turn a melody into the curves a voice's model plays from, never leaving the voice's range. */
export function perform(melody: Melody, voice: VoiceManifest): Performance {
  const { notes, moved, clamped } = fitRange(melody, voice);
  const [opening] = notes;
  if (!opening) throw new MidiError('The file has no melody notes.');
  const end = Math.max(...notes.map((note) => note.end));
  const frames = Math.min(frameOf(end + voice.release.seconds) + 1, MAX_FRAMES);
  const noteSpans = spans(notes, voice, frames);
  return {
    f0Hz: pitchCurve(noteSpans, melody.bends, voice, frames, opening),
    loudnessDb: loudnessCurve(noteSpans, melody, voice, frames).map(round),
    notesMoved: moved,
    notesClamped: clamped,
  };
}
