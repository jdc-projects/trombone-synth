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

/** A controller value from 0 to 127, from a time onwards. */
export interface Level {
  time: number;
  value: number;
}

export interface Melody {
  notes: Note[];
  bends: Bend[];
  /** Channel volume (CC 7) and expression (CC 11) changes, empty when the file sets none. */
  volume: Level[];
  expression: Level[];
  duration: number;
}

export class MidiError extends Error {}

const PERCUSSION_CHANNEL = 9;
const DEFAULT_BEND_RANGE = 2;
const DEFAULT_MICROSECONDS_PER_BEAT = 500_000;
const BEND_CENTRE = 8192;
const CC = {
  dataMsb: 6,
  dataLsb: 38,
  volume: 7,
  expression: 11,
  nrpnLsb: 98,
  nrpnMsb: 99,
  rpnLsb: 100,
  rpnMsb: 101,
  resetAll: 121,
} as const;
const NULL_PARAMETER = 127;
const FULL = 127;

type Timed = MidiEvent & { tick: number };

/**
 * The last item at or before a position, in items ordered by it, by binary search: melodies can
 * hold tens of thousands of events, read at every frame.
 */
export function lastAtOrBefore<T>(
  items: readonly T[],
  position: (item: T) => number,
  at: number,
): T | undefined {
  return items[countAtOrBefore(items, position, at) - 1];
}

/** How many items, ordered by a position, are at or before it. */
export function countAtOrBefore<T>(
  items: readonly T[],
  position: (item: T) => number,
  at: number,
): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const item = items[middle] as T;
    if (position(item) <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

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
    return after(lastAtOrBefore(changes, (change) => change.tick, tick) ?? origin, tick);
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

/**
 * Bend range follows RPN 0 (pitch bend sensitivity): semitones in the data MSB, cents in the LSB,
 * in either order. Selecting an NRPN, or resetting all controllers, deselects it.
 */
function bendRangeTracker() {
  let msb = NULL_PARAMETER;
  let lsb = NULL_PARAMETER;
  let semitones = DEFAULT_BEND_RANGE;
  let cents = 0;
  const deselect = () => {
    msb = NULL_PARAMETER;
    lsb = NULL_PARAMETER;
  };
  const selection = new Map<number, (value: number) => void>([
    [CC.rpnMsb, (value) => (msb = value)],
    [CC.rpnLsb, (value) => (lsb = value)],
    [CC.nrpnMsb, deselect],
    [CC.nrpnLsb, deselect],
    [CC.resetAll, deselect],
  ]);
  const data = new Map<number, (value: number) => void>([
    [CC.dataMsb, (value) => (semitones = value)],
    [CC.dataLsb, (value) => (cents = value)],
  ]);
  return {
    get range() {
      return semitones + cents / 100;
    },
    controller(type: number, value: number) {
      const bendRangeSelected = msb === 0 && lsb === 0;
      const handle = selection.get(type) ?? (bendRangeSelected ? data.get(type) : undefined);
      handle?.(value);
    },
  };
}

/** Pair note-ons with note-offs; a note never released ends with the file. */
function pairNotes(events: Timed[], seconds: (tick: number) => number, lastTick: number): Note[] {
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
  for (const [pitch, stack] of sounding) for (const start of stack) close(pitch, start, lastTick);
  return notes;
}

/**
 * One note at a time: of notes starting together the highest is kept, and an overlapping note
 * takes over from the earlier one, which does not resume. The change is legato unless the pitch
 * repeats, which a player re-tongues.
 */
export function oneAtATime(notes: Note[]): Note[] {
  const ordered = [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
  const kept: Note[] = [];
  for (const note of ordered) {
    const previous = kept.at(-1);
    if (previous && note.start === previous.start) continue;
    if (previous && note.start < previous.end) {
      previous.end = note.start;
      kept.push({ ...note, legato: note.pitch !== previous.pitch });
    } else kept.push({ ...note });
  }
  return kept;
}

/** Pitch bends in semitones, and channel volume and expression, from the melody channel's events. */
function controls(events: Timed[], seconds: (tick: number) => number) {
  const range = bendRangeTracker();
  const bends: Bend[] = [];
  const volume: Level[] = [];
  const expression: Level[] = [];
  // Resetting all controllers centres the bend and restores full expression, but leaves volume.
  const reset = (time: number) => {
    if (bends.length > 0) bends.push({ time, semitones: 0 });
    if (expression.length > 0) expression.push({ time, value: FULL });
  };
  const handlers = new Map<number, (time: number, value: number) => void>([
    [CC.volume, (time, value) => volume.push({ time, value })],
    [CC.expression, (time, value) => expression.push({ time, value })],
    [CC.resetAll, reset],
  ]);
  for (const event of events) {
    const time = seconds(event.tick);
    if (event.type === 'pitchBend') {
      bends.push({ time, semitones: (event.value / BEND_CENTRE) * range.range });
    }
    if (event.type === 'controller') {
      range.controller(event.controllerType, event.value);
      handlers.get(event.controllerType)?.(time, event.value);
    }
  }
  return { bends, volume, expression };
}

/** Read the melody line of a standard MIDI file. */
export function parseMelody(bytes: Uint8Array): Melody {
  let data: MidiData;
  try {
    data = parseMidi(bytes);
  } catch (error) {
    // The parser's message quotes the file's bytes, so it stays out of what callers see.
    throw new MidiError('Not a readable MIDI file.', { cause: error });
  }
  const { ticksPerBeat } = data.header;
  if (!ticksPerBeat) throw new MidiError('Timecode-based MIDI files are not supported.');

  const events = timeline(data);
  const seconds = clock(events, ticksPerBeat);
  const channel = melodyChannel(events);
  const lastTick = events.reduce((latest, event) => Math.max(latest, event.tick), 0);
  const own = events.filter((event) => 'channel' in event && event.channel === channel);

  const { bends, volume, expression } = controls(own, seconds);
  const notes = oneAtATime(pairNotes(own, seconds, lastTick));
  const duration = Math.max(0, ...notes.map((note) => note.end));
  return { notes, bends, volume, expression, duration };
}

/** The bend in force at a time, in semitones. */
export function bendAt(bends: Bend[], time: number): number {
  return lastAtOrBefore(bends, (bend) => bend.time, time)?.semitones ?? 0;
}

/** A controller's value at a time, as a fraction of full; full when the file never sets it. */
export function levelAt(levels: Level[], time: number): number {
  return (lastAtOrBefore(levels, (level) => level.time, time)?.value ?? FULL) / FULL;
}
