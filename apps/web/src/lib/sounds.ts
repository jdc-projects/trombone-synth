import { encodeWav, parseMelody, referenceTone, type Melody } from '@trombone-synth/performance';

import { renderTone, scheduleTone } from './reference-audio';
import { renderSampled, SAMPLE_RATE } from './sampled-audio';

/** A melody made ready to play live or to render to a file. */
export interface Sound {
  /** Start it on the context's output now; the node ends when the sound does. */
  start: (context: AudioContext) => AudioScheduledSourceNode;
  render: () => Promise<Float32Array>;
}

export type SourceId = 'pitch-reference' | 'sampled-trombone';

export const SOURCES: Record<SourceId, { label: string; description: string }> = {
  'pitch-reference': {
    label: 'Pitch reference',
    description: "A plain sine wave at each note's pitch, following every slide.",
  },
  'sampled-trombone': {
    label: 'Sampled trombone',
    description:
      'A General MIDI soundfont trombone (FluidR3, MIT licence), bent through each slide: the baseline the models must beat.',
  },
};

export class SoundBankError extends Error {}

const SOUND_BANK = '/soundfonts/trombone.sf2';

async function fetchMelody(id: string, signal: AbortSignal): Promise<Melody> {
  const response = await fetch(`/api/v1/melodies/${encodeURIComponent(id)}/midi`, { signal });
  if (!response.ok) throw new Error(`MIDI request failed: ${String(response.status)}`);
  return parseMelody(new Uint8Array(await response.arrayBuffer()));
}

async function fetchSoundBank(signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(SOUND_BANK, { signal }).catch((error: unknown) => {
    throw new SoundBankError(String(error));
  });
  if (!response.ok)
    throw new SoundBankError(`Sound bank request failed: ${String(response.status)}`);
  return response.arrayBuffer();
}

/** Let the page repaint between stretches of rendering. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function playSamples(context: AudioContext, samples: Float32Array): AudioScheduledSourceNode {
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE });
  buffer.copyToChannel(Float32Array.from(samples), 0);
  const source = new AudioBufferSourceNode(context, { buffer });
  source.connect(context.destination);
  source.start();
  return source;
}

/** Fetch a library melody and prepare it through a source. */
export async function prepareSound(
  id: string,
  source: SourceId,
  signal: AbortSignal,
): Promise<Sound> {
  if (source === 'pitch-reference') {
    const tone = referenceTone(await fetchMelody(id, signal));
    return { start: (context) => scheduleTone(context, tone), render: () => renderTone(tone) };
  }
  const [melody, soundBank] = await Promise.all([fetchMelody(id, signal), fetchSoundBank(signal)]);
  const samples = await renderSampled(melody, soundBank, nextFrame);
  return {
    start: (context) => playSamples(context, samples),
    render: () => Promise.resolve(samples),
  };
}

/** Hand samples to the browser as a WAV file to save. */
export function downloadWav(samples: Float32Array, name: string): void {
  const blob = new Blob([encodeWav(samples, SAMPLE_RATE)], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start reading the file after the click returns.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}
