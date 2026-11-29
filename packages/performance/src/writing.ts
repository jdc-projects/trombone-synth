import { writeMidi, type MidiEvent } from 'midi-file';

/** An event placed at an absolute tick. */
export type At = MidiEvent & { at: number };

export const TICKS_PER_BEAT = 480;

const END_OF_TRACK: MidiEvent = { deltaTime: 0, meta: true, type: 'endOfTrack' };

/** A MIDI file from tracks of events placed at absolute ticks. */
export function midiFile(tracks: At[][], ticksPerBeat = TICKS_PER_BEAT): Uint8Array {
  const relative = tracks.map((track) => {
    let last = 0;
    const events = [...track]
      .sort((a, b) => a.at - b.at)
      .map(({ at, ...event }): MidiEvent => {
        const deltaTime = at - last;
        last = at;
        return { ...event, deltaTime };
      });
    return [...events, END_OF_TRACK];
  });
  const header = { format: 1 as const, numTracks: tracks.length, ticksPerBeat };
  return Uint8Array.from(writeMidi({ header, tracks: relative }));
}

export const noteOn = (at: number, noteNumber: number, channel = 0, velocity = 100): At => ({
  at,
  deltaTime: 0,
  type: 'noteOn',
  channel,
  noteNumber,
  velocity,
});

/** Velocity here is release velocity, which players may use and the melody ignores. */
export const noteOff = (at: number, noteNumber: number, channel = 0, velocity = 0): At => ({
  at,
  deltaTime: 0,
  type: 'noteOff',
  channel,
  noteNumber,
  velocity,
});

export const note = (
  at: number,
  length: number,
  noteNumber: number,
  channel = 0,
  velocity = 100,
): At[] => [noteOn(at, noteNumber, channel, velocity), noteOff(at + length, noteNumber, channel)];

export const cc = (at: number, controllerType: number, value: number, channel = 0): At => ({
  at,
  deltaTime: 0,
  type: 'controller',
  channel,
  controllerType,
  value,
});

/** A pitch bend from −8192 to 8191. */
export const bend = (at: number, value: number, channel = 0): At => ({
  at,
  deltaTime: 0,
  type: 'pitchBend',
  channel,
  value,
});

/** RPN 0: declare the pitch bend range. */
export const bendRange = (at: number, semitones: number, cents = 0, channel = 0): At[] => [
  cc(at, 101, 0, channel),
  cc(at, 100, 0, channel),
  cc(at, 6, semitones, channel),
  cc(at, 38, cents, channel),
];

export const tempo = (at: number, microsecondsPerBeat: number): At => ({
  at,
  deltaTime: 0,
  meta: true,
  type: 'setTempo',
  microsecondsPerBeat,
});
