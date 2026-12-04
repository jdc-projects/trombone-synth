import { createRequire } from 'node:module';

import type { Decoder } from 'libflacjs/lib/decoder.js';
import type { Encoder } from 'libflacjs/lib/encoder.js';

type Flac = ConstructorParameters<typeof Encoder>[0];

// libFLAC itself, compiled to JavaScript, which loads synchronously; its helpers are CommonJS.
const require = createRequire(import.meta.url);
const flac = require('libflacjs/dist/libflac.js') as Flac;
const { Decoder: FlacDecoder } = require('libflacjs/lib/decoder.js') as {
  Decoder: typeof Decoder;
};
const { Encoder: FlacEncoder } = require('libflacjs/lib/encoder.js') as {
  Encoder: typeof Encoder;
};

const FULL_SCALE = 0x7fff;

async function ready(): Promise<void> {
  if (flac.isReady()) return;
  await new Promise<void>((resolve) => {
    flac.on('ready', () => {
      resolve();
    });
  });
}

/** Mono audio and its sample rate. */
export interface Audio {
  samples: Float32Array;
  sampleRate: number;
}

/** A 16-bit FLAC's first channel, as samples in [-1, 1]. */
export async function decodeFlac(bytes: Uint8Array): Promise<Audio> {
  await ready();
  const decoder = new FlacDecoder(flac, { verify: false });
  try {
    if (!decoder.decode(new Uint8Array(bytes))) throw new Error('The FLAC could not be decoded');
    const { metadata } = decoder;
    if (!metadata || metadata.bitsPerSample !== 16) throw new Error('The FLAC is not 16-bit');
    const [first] = decoder.getSamples(false);
    if (!first) throw new Error('The FLAC has no audio');
    const pcm = new Int16Array(first.buffer, first.byteOffset, first.byteLength / 2);
    return {
      samples: Float32Array.from(pcm, (sample) => sample / FULL_SCALE),
      sampleRate: metadata.sampleRate,
    };
  } finally {
    decoder.destroy();
  }
}

/** Mono 16-bit FLAC of `audio`, clipped to full scale. */
export async function encodeFlac({ samples, sampleRate }: Audio): Promise<Buffer> {
  await ready();
  const encoder = new FlacEncoder(flac, {
    sampleRate,
    channels: 1,
    bitsPerSample: 16,
    compression: 5,
    totalSamples: samples.length,
  });
  try {
    const pcm = Int32Array.from(samples, (sample) =>
      Math.round(Math.max(-1, Math.min(1, sample)) * FULL_SCALE),
    );
    if (!encoder.encode([pcm]) || !encoder.encode())
      throw new Error('The FLAC could not be encoded');
    return Buffer.from(encoder.getSamples());
  } finally {
    encoder.destroy();
  }
}
