import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SESSION_FILES } from './session.ts';

const recordings = new URL('../../../recordings/', import.meta.url);

/** Sample rate, channels and bits per sample, from a FLAC file's STREAMINFO block. */
function streamInfo(bytes: Buffer): { rate: number; channels: number; bits: number } {
  if (bytes.toString('latin1', 0, 4) !== 'fLaC') throw new Error('Not a FLAC file');
  // STREAMINFO follows the marker and its 4-byte header; the format fields start 10 bytes in.
  const fields = bytes.readUInt32BE(18);
  return {
    rate: fields >>> 12,
    channels: ((fields >>> 9) & 0b111) + 1,
    bits: ((fields >>> 4) & 0b11111) + 1,
  };
}

describe('recordings', () => {
  it('holds every take in the session and nothing else', async () => {
    const found = (await readdir(recordings, { recursive: true }))
      .filter((file) => file.endsWith('.flac'))
      .sort();
    expect(found).toEqual([...SESSION_FILES].sort());
  });

  it.each(SESSION_FILES)('has %s as 48 kHz, 24-bit, mono FLAC', async (file) => {
    const bytes = await readFile(fileURLToPath(new URL(file, recordings)));
    expect(streamInfo(bytes)).toEqual({ rate: 48_000, channels: 1, bits: 24 });
  });
});
