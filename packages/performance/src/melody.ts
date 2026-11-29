import { parseMidi, type MidiData, type MidiEvent } from 'midi-file';

/** A note in seconds. `legato` means it takes over from an overlapping earlier note. */
export interface Note {
  start: number;
  end: number;
  pitch: number;
  velocity: number;
  legato: boolean;
}

/** A pitch bend, already converted to semitones with the range in force at the time. */
export interface Bend {
  time: number;
  semitones: number;
}

export interface Melody {
  notes: Note[];
  bends: Bend[];
  duration: number;
}

export class MidiError extends Error {}

const PERCUSSION_CHANNEL = 9;
const DEFAULT_BEND_RANGE = 2;
const DEFAULT_MICROSECONDS_PER_BEAT = 500_000;
const BEND_CENTRE = 8192;
const CC = { rpnMsb: 101, rpnLsb: 100, dataMsb: 6, dataLsb: 38 } as const;

type Timed = MidiEvent & { tick: number };

/** Every event from every track, in time order. */
function timeline(data: MidiData): Timed[] {
  const events = data.tracks.flatMap((track) => {
    let tick = 0;
    return track.map((event) => ({ ...event, tick: (tick += event.deltaTime) }));
  });
  return events.sort((a, b) => a.tick - b.tick);
}

interface TempoChange {
  tick: number;
  seconds: number;
  microsecondsPerBeat: number;
}

/** Converts ticks to seconds through every tempo change. */
function clock(events: Timed[], ticksPerBeat: number): (tick: number) => number {
  const after = (change: TempoChange, tick: number) =>
    change.seconds + ((tick - change.tick) * change.microsecondsPerBeat) / ticksPerBeat / 1e6;
  const origin = { tick: 0, seconds: 0, microsecondsPerBeat: DEFAULT_MICROSECONDS_PER_BEAT };
  const changes: TempoChange[] = [];
  let last = origin;
  for (const event of events) {
    if (event.type !== 'setTempo') continue;
    const { tick, microsecondsPerBeat } = event;
    last = { tick, microsecondsPerBeat, seconds: after(last, tick) };
    changes.push(last);
  }
  return (tick) => {
    let current = origin;
    for (const change of changes) if (change.tick <= tick) current = change;
    return after(current, tick);
  };
}

type NoteOn = Extract<Timed, { type: 'noteOn' }>;

// midi-file already reports a note-on with no velocity as a note-off.
const isNoteOn = (event: Timed): event is NoteOn => event.type === 'noteOn';

/** The first channel to play a note, ignoring percussion. */
function melodyChannel(events: Timed[]): number {
  const first = events.find((event) => isNoteOn(event) && event.channel !== PERCUSSION_CHANNEL);
  if (!first || !isNoteOn(first)) throw new MidiError('The file has no melody notes.');
  return first.channel;
}

/** Bend range follows RPN 0 (pitch bend sensitivity): semitones, plus cents in the LSB. */
function bendRangeTracker() {
  let msb = 127;
  let lsb = 127;
  let range = DEFAULT_BEND_RANGE;
  return {
    get range() {
      return range;
    },
    controller(type: number, value: number) {
      if (type === CC.rpnMsb) msb = value;
      else if (type === CC.rpnLsb) lsb = value;
      else if (msb !== 0 || lsb !== 0) return;
      else if (type === CC.dataMsb) range = value;
      else if (type === CC.dataLsb) range = Math.trunc(range) + value / 100;
    },
  };
}

/** Pair note-ons with note-offs; a note never released ends with the file. */
function pairNotes(events: Timed[], seconds: (tick: number) => number): Note[] {
  const sounding = new Map<number, { tick: number; velocity: number }[]>();
  const notes: Note[] = [];
  const close = (pitch: number, start: { tick: number; velocity: number }, tick: number) => {
    if (tick > start.tick) {
      const note = { start: seconds(start.tick), end: seconds(tick), pitch, legato: false };
      notes.push({ ...note, velocity: start.velocity });
    }
  };
  for (const event of events) {
    if (event.type !== 'noteOn' && event.type !== 'noteOff') continue;
    const stack = sounding.get(event.noteNumber) ?? [];
    if (isNoteOn(event)) sounding.set(event.noteNumber, [...stack, event]);
    else {
      const start = stack.shift();
      if (start) close(event.noteNumber, start, event.tick);
    }
  }
  const lastTick = events.reduce((latest, event) => Math.max(latest, event.tick), 0);
  for (const [pitch, stack] of sounding) for (const start of stack) close(pitch, start, lastTick);
  return notes;
}

/**
 * One note at a time: of notes starting together the highest is kept, and an overlapping note
 * takes over from the earlier one, which then counts as legato.
 */
export function oneAtATime(notes: Note[]): Note[] {
  const ordered = [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
  const kept: Note[] = [];
  for (const note of ordered) {
    const previous = kept.at(-1);
    if (previous && note.start === previous.start) continue;
    if (previous && note.start < previous.end) {
      previous.end = note.start;
      kept.push({ ...note, legato: true });
    } else kept.push({ ...note });
  }
  return kept;
}

/** Read the melody line of a standard MIDI file. */
export function parseMelody(bytes: Uint8Array): Melody {
  let data: MidiData;
  try {
    data = parseMidi(bytes);
  } catch (error) {
    throw new MidiError(`Not a readable MIDI file: ${String(error)}`);
  }
  const { ticksPerBeat } = data.header;
  if (!ticksPerBeat) throw new MidiError('Timecode-based MIDI files are not supported.');

  const events = timeline(data);
  const seconds = clock(events, ticksPerBeat);
  const channel = melodyChannel(events);
  const own = events.filter((event) => 'channel' in event && event.channel === channel);

  const range = bendRangeTracker();
  const bends: Bend[] = [];
  for (const event of own) {
    if (event.type === 'controller') range.controller(event.controllerType, event.value);
    if (event.type === 'pitchBend') {
      const semitones = (event.value / BEND_CENTRE) * range.range;
      bends.push({ time: seconds(event.tick), semitones });
    }
  }

  const notes = oneAtATime(pairNotes(own, seconds));
  return { notes, bends, duration: Math.max(0, ...notes.map((note) => note.end)) };
}

/** The bend in force at a time, in semitones. */
export function bendAt(bends: Bend[], time: number): number {
  return bends.findLast((bend) => bend.time <= time)?.semitones ?? 0;
}
