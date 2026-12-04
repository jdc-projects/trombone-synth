import { VOICES, type VoiceId } from '@trombone-synth/contracts';
import { encodeWav, referenceTone, type Melody } from '@trombone-synth/performance';
import { SoundBankLoader, type BasicSoundBank } from 'spessasynth_core';

import { renderTone } from './reference-audio';
import { renderSampled, SAMPLE_RATE } from '@trombone-synth/performance/sampled';

/** The browser's own sources, which cost nothing to play. */
export type BrowserSource = 'pitch-reference' | 'sampled-trombone';
type ModelSource = 'professional' | 'mine';
export type SourceId = BrowserSource | ModelSource | 'recording';

export const SOURCE_IDS: readonly SourceId[] = [
  'pitch-reference',
  'sampled-trombone',
  'professional',
  'mine',
  'recording',
];

/** The sources that play in one of my voices, so offer a voice choice. */
export const inMyVoice = (source: SourceId) => source === 'mine' || source === 'recording';

const MY_VOICES = VOICES.filter(({ model }) => model === 'mine').map(({ id }) => id);

/** The voices a library melody was really recorded in; none for an upload. */
export const recordedVoices = (melody: { recordings: readonly VoiceId[] } | undefined) =>
  melody?.recordings ?? [];

/** The sources a melody has: the real recording only if it was recorded. */
export const sourcesFor = (recorded: readonly VoiceId[]) =>
  SOURCE_IDS.filter((id) => id !== 'recording' || recorded.length > 0);

/** The voices to choose between: those recorded, for the recording. */
export const voicesFor = (source: SourceId, recorded: readonly VoiceId[]) =>
  source === 'recording' ? recorded : MY_VOICES;

/**
 * The source and voice to play, given a melody's recorded voices: an address may name the
 * recording for a melody without one, or a voice it was not recorded in.
 */
export function playable(
  { source, voice }: { source: SourceId; voice: VoiceId },
  recorded: readonly VoiceId[],
): { source: SourceId; voice: VoiceId } {
  if (source !== 'recording') return { source, voice };
  if (recorded.length === 0) return { source: 'pitch-reference', voice };
  return { source, voice: recorded.includes(voice) ? voice : (recorded[0] ?? voice) };
}

export const isModel = (source: SourceId): source is ModelSource =>
  source === 'professional' || source === 'mine';

export const SOURCES: Record<SourceId, { label: string; description: string }> = {
  'pitch-reference': {
    label: 'Sine wave',
    description: 'Just the notes: a plain tone at each pitch, following every slide.',
  },
  'sampled-trombone': {
    label: 'Sampled trombone',
    description:
      'A standard General MIDI trombone, bent through each slide: the baseline the models have to beat.',
  },
  professional: {
    label: 'Professional model',
    description: 'A model trained on free samples of a professional trombonist. Played on a GPU.',
  },
  mine: {
    label: 'My model',
    description: 'A model trained on my own playing, open or muted. Played on a GPU.',
  },
  recording: {
    label: 'Real recording',
    description:
      'Me playing it, in the same voice. Only the test tunes have one, and no model was trained on them.',
  },
};

/** The voice a model source plays in. */
export const voiceOf = (source: ModelSource, mine: VoiceId): VoiceId =>
  source === 'professional' ? 'professional' : mine;

export class SoundBankError extends Error {}

const SOUND_BANK = '/soundfonts/trombone.sf3';

/** The sound bank, read and checked; any failure is reported as the sound bank's. */
export async function loadSoundBank(signal: AbortSignal): Promise<BasicSoundBank> {
  try {
    const response = await fetch(SOUND_BANK, { signal });
    if (!response.ok) throw new Error(`Sound bank request failed: ${String(response.status)}`);
    return SoundBankLoader.fromArrayBuffer(await response.arrayBuffer());
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SoundBankError(String(error), { cause: error });
  }
}

/** Let the page repaint between stretches of rendering, and stop if no longer wanted. */
const nextFrame = (signal: AbortSignal) => () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0)).then(() => {
    signal.throwIfAborted();
  });

/** Samples as a buffer any audio context can play. */
function toAudioBuffer(samples: Float32Array): AudioBuffer {
  const buffer = new AudioBuffer({ length: Math.max(1, samples.length), sampleRate: SAMPLE_RATE });
  buffer.copyToChannel(Float32Array.from(samples), 0);
  return buffer;
}

/** Render a melody through one of the browser's sources. */
export async function renderInBrowser(
  melody: Melody,
  source: BrowserSource,
  soundBank: () => Promise<BasicSoundBank>,
  signal: AbortSignal,
): Promise<AudioBuffer> {
  if (source === 'pitch-reference') return toAudioBuffer(await renderTone(referenceTone(melody)));
  const samples = await renderSampled(melody, await soundBank(), nextFrame(signal));
  return toAudioBuffer(samples);
}

/** Fetch and decode a model's render. */
export async function fetchRender(url: string, signal: AbortSignal): Promise<AudioBuffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Render audio request failed: ${String(response.status)}`);
  const decoder = new OfflineAudioContext({ length: 1, sampleRate: SAMPLE_RATE });
  return decoder.decodeAudioData(await response.arrayBuffer());
}

/** Hand a buffer to the browser as a WAV file to save. */
export function downloadWav(buffer: AudioBuffer, name: string): void {
  const blob = new Blob([encodeWav(buffer.getChannelData(0), SAMPLE_RATE)], {
    type: 'audio/wav',
  });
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
