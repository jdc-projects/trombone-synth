import type { VoiceId } from '@trombone-synth/contracts';

/** The melody to play: one from the library, or a MIDI file the user chose. */
export type Choice = {
  /** Different for every melody and every upload, even of the same file. */
  key: string;
  /** For file names. */
  name: string;
  title: string;
} & ({ melody: string } | { midi: Uint8Array });

/** The chosen melody's MIDI file. */
export async function midiOf(choice: Choice, signal: AbortSignal): Promise<Uint8Array> {
  if ('midi' in choice) return choice.midi;
  const response = await fetch(`/api/v1/melodies/${encodeURIComponent(choice.melody)}/midi`, {
    signal,
  });
  if (!response.ok) throw new Error(`MIDI request failed: ${String(response.status)}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Base64 by way of `btoa`, which every browser has; `Uint8Array.toBase64` is too recent. */
const base64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

/** The body of a render request for the chosen melody. */
export const renderRequest = (choice: Choice, voice: VoiceId) =>
  'midi' in choice ? { voice, midiBase64: base64(choice.midi) } : { voice, melody: choice.melody };
