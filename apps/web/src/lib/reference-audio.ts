import type { Tone } from '@trombone-synth/performance';

import { SAMPLE_RATE } from '@trombone-synth/performance/sampled';

/** Wire a sine and its envelope to the context's output, starting `at` seconds from now. */
function scheduleTone(context: BaseAudioContext, tone: Tone, at = context.currentTime) {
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

/** Render the tone offline, faster than real time. */
export async function renderTone(tone: Tone): Promise<Float32Array> {
  const length = Math.max(1, Math.ceil(tone.duration * SAMPLE_RATE));
  const context = new OfflineAudioContext({ numberOfChannels: 1, length, sampleRate: SAMPLE_RATE });
  scheduleTone(context, tone, 0);
  return (await context.startRendering()).getChannelData(0);
}
