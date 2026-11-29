import { readFile } from 'node:fs/promises';

import type { Download } from '@playwright/test';

/** The samples of a downloaded 16-bit mono WAV, as numbers from −1 to 1. */
export async function readWav(download: Download): Promise<{ rate: number; samples: number[] }> {
  const bytes = await readFile(await download.path());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rate = view.getUint32(24, true);
  const count = view.getUint32(40, true) / 2;
  const samples = Array.from({ length: count }, (_, i) => view.getInt16(44 + 2 * i, true) / 0x7fff);
  return { rate, samples };
}

/** Pitch over 0.2 s centred on a time, by counting upward zero crossings of a sine. */
export function frequencyAt({ rate, samples }: { rate: number; samples: number[] }, time: number) {
  const window = samples.slice(Math.round((time - 0.1) * rate), Math.round((time + 0.1) * rate));
  const crossings = window.filter((sample, i) => i > 0 && (window[i - 1] ?? 0) < 0 && sample >= 0);
  return crossings.length / 0.2;
}
