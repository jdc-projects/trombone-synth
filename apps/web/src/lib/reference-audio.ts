import type { Tone } from '@trombone-synth/performance';

import { encodeWav } from './wav';

const SAMPLE_RATE = 48_000;

/** Wire a sine and its envelope to the context's output, starting `at` seconds from now. */
export function scheduleTone(context: BaseAudioContext, tone: Tone, at = context.currentTime) {
  const oscillator = new OscillatorNode(context, { type: 'sine' });
  const gain = new GainNode(context, { gain: 0 });
  for (const { time, value } of tone.frequencyHz) {
    oscillator.frequency.setValueAtTime(value, at + time);
  }
  for (const { time, value } of tone.gain) gain.gain.linearRampToValueAtTime(value, at + time);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + tone.duration);
  return oscillator;
}

/** Render the tone offline, faster than real time, as a WAV file. */
async function renderWav(tone: Tone): Promise<Blob> {
  const length = Math.max(1, Math.ceil(tone.duration * SAMPLE_RATE));
  const context = new OfflineAudioContext({ numberOfChannels: 1, length, sampleRate: SAMPLE_RATE });
  scheduleTone(context, tone, 0);
  const rendered = await context.startRendering();
  return new Blob([encodeWav(rendered.getChannelData(0), SAMPLE_RATE)], { type: 'audio/wav' });
}

/** Render the tone and hand it to the browser as a file to save. */
export async function downloadWav(tone: Tone, name: string): Promise<void> {
  const url = URL.createObjectURL(await renderWav(tone));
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
