import type { Melody } from './melody.ts';
import { SpessaSynthProcessor, type BasicSoundBank } from 'spessasynth_core';

export const SAMPLE_RATE = 48_000;
const TROMBONE_PROGRAM = 57; // General MIDI 58, zero-based
// The melody's bends are already in semitones; a wide range keeps any of them in reach.
const BEND_RANGE = 24;
const BEND_CENTRE = 8192;
const BLOCK = 128; // the most the synthesizer renders at once
const TAIL_SECONDS = 1; // room for the last note's release
const PEAK = 0.8;
const PAUSE_EVERY = SAMPLE_RATE; // samples rendered between pauses, so the page stays responsive
const CC = { dataMsb: 6, dataLsb: 38, rpnLsb: 100, rpnMsb: 101 } as const;

interface Event {
  time: number;
  /** Note-offs, then bends, then note-ons when events share a time. */
  order: number;
  apply: (synth: SpessaSynthProcessor) => void;
}

function events({ notes, bends }: Melody): Event[] {
  const wheel = (semitones: number) =>
    Math.max(0, Math.min(16_383, BEND_CENTRE + Math.round((semitones / BEND_RANGE) * BEND_CENTRE)));
  const noteEvents = notes.flatMap(({ start, end, pitch, velocity }): Event[] => [
    {
      time: start,
      order: 2,
      apply: (synth) => {
        synth.noteOn(0, pitch, velocity);
      },
    },
    {
      time: end,
      order: 0,
      apply: (synth) => {
        synth.noteOff(0, pitch);
      },
    },
  ]);
  const bendEvents = bends.map(({ time, semitones }): Event => ({
    time,
    order: 1,
    apply: (synth) => {
      synth.pitchWheel(0, wheel(semitones));
    },
  }));
  return [...noteEvents, ...bendEvents].toSorted((a, b) => a.time - b.time || a.order - b.order);
}

/** Render the events into the buffers, yielding after every stretch of `PAUSE_EVERY` samples. */
function* render(
  synth: SpessaSynthProcessor,
  scheduled: Event[],
  left: Float32Array,
  right: Float32Array,
): Generator<void> {
  let rendered = 0;
  let sincePause = 0;
  const pending = [...scheduled];
  while (rendered < left.length) {
    while (pending[0] && Math.round(pending[0].time * SAMPLE_RATE) <= rendered) {
      pending.shift()?.apply(synth);
    }
    const nextEvent = pending[0] ? Math.round(pending[0].time * SAMPLE_RATE) : left.length;
    const count = Math.min(BLOCK, nextEvent - rendered, left.length - rendered);
    synth.process(left, right, rendered, count);
    rendered += count;
    sincePause += count;
    if (sincePause >= PAUSE_EVERY) {
      sincePause = 0;
      yield;
    }
  }
}

/**
 * Render a melody through a General MIDI sound bank's trombone, following every bend, as mono
 * samples scaled to a fixed peak. Every note is attacked afresh, legato or not, as a sampled
 * instrument plays MIDI. `pause` is awaited now and then so a page can repaint or cancel.
 */
export async function renderSampled(
  melody: Melody,
  soundBank: BasicSoundBank,
  pause: () => Promise<void> = () => Promise.resolve(),
): Promise<Float32Array> {
  const synth = new SpessaSynthProcessor(SAMPLE_RATE, { effectsEnabled: false });
  synth.soundBankManager.addSoundBank(soundBank, 'trombone');
  await synth.ready;
  synth.programChange(0, TROMBONE_PROGRAM);
  for (const [controller, value] of [
    [CC.rpnMsb, 0],
    [CC.rpnLsb, 0],
    [CC.dataMsb, BEND_RANGE],
    [CC.dataLsb, 0],
  ] as const) {
    synth.controllerChange(0, controller, value);
  }

  const length = Math.ceil((melody.duration + TAIL_SECONDS) * SAMPLE_RATE);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const steps = render(synth, events(melody), left, right);
  // Render a stretch at a time, pausing between stretches.
  const drain = async (): Promise<void> => {
    if (steps.next().done) return;
    await pause();
    return drain();
  };
  await drain();

  // The channels are the same length, so every index is in both.
  const mono = left.map((sample, index) => (sample + Number(right[index])) / 2);
  const peak = mono.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  return peak > 0 ? mono.map((sample) => (sample * PEAK) / peak) : mono;
}
