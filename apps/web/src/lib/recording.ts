import type { VoiceId } from '@trombone-synth/contracts';

import { SAMPLE_RATE } from '@trombone-synth/performance/sampled';

/** Frames of 10 ms, over which a recording's level is measured. */
const FRAME = SAMPLE_RATE / 100;
/** Sound starts at the first frame within this many decibels of the loudest. */
const ONSET_BELOW_PEAK_DB = 30;

/** Where the playing starts in a recording, in samples: the first frame near its loudest level. */
export function onsetOf(samples: Float32Array): number {
  const levels: number[] = [];
  for (let start = 0; start < samples.length; start += FRAME) {
    let sum = 0;
    const end = Math.min(start + FRAME, samples.length);
    for (let index = start; index < end; index += 1) sum += (samples[index] ?? 0) ** 2;
    levels.push(sum / Math.max(1, end - start));
  }
  const loudest = Math.max(0, ...levels);
  if (loudest === 0) return 0;
  const threshold = loudest * 10 ** (-ONSET_BELOW_PEAK_DB / 10);
  return (
    Math.max(
      0,
      levels.findIndex((level) => level >= threshold),
    ) * FRAME
  );
}

/**
 * The recording moved so its playing starts where the melody's first note does, so switching
 * between it and the other sources stays in step: the recording has a lead-in of silence and
 * counting, the MIDI none.
 */
export function alignToMelody(samples: Float32Array, firstNoteSeconds: number): Float32Array {
  const shift = onsetOf(samples) - Math.round(firstNoteSeconds * SAMPLE_RATE);
  if (shift >= 0) return samples.slice(shift);
  const padded = new Float32Array(samples.length - shift);
  padded.set(samples, -shift);
  return padded;
}

export const recordingUrl = (melody: string, voice: VoiceId) =>
  `/api/v1/melodies/${encodeURIComponent(melody)}/recordings/${voice}`;

/** Which recording to fetch and where its melody starts, once a library melody is read. */
interface RecordingRequest {
  melody: string;
  firstNoteSeconds: number;
}

export function recordingRequest(
  choice: { melody: string } | { midi: Uint8Array },
  notes: { notes: readonly { start: number }[] } | undefined,
): RecordingRequest | undefined {
  if (!('melody' in choice) || !notes) return undefined;
  return { melody: choice.melody, firstNoteSeconds: notes.notes[0]?.start ?? 0 };
}

/** Fetch, decode and align the real recording of a test tune. */
export async function fetchRecording(
  request: RecordingRequest | undefined,
  voice: VoiceId,
  signal: AbortSignal,
): Promise<AudioBuffer> {
  if (!request) throw new Error('No library melody to fetch a recording of');
  const { melody, firstNoteSeconds } = request;
  const response = await fetch(recordingUrl(melody, voice), { signal });
  if (!response.ok) throw new Error(`Recording request failed: ${String(response.status)}`);
  const decoder = new OfflineAudioContext({ length: 1, sampleRate: SAMPLE_RATE });
  const decoded = await decoder.decodeAudioData(await response.arrayBuffer());
  const aligned = alignToMelody(decoded.getChannelData(0), firstNoteSeconds);
  const buffer = new AudioBuffer({ length: Math.max(1, aligned.length), sampleRate: SAMPLE_RATE });
  buffer.copyToChannel(Float32Array.from(aligned), 0);
  return buffer;
}
