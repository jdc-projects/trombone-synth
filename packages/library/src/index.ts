import { readFile } from 'node:fs/promises';

export * from './catalog.ts';

/** Where a melody's MIDI file is kept; the same relative path from source and build output. */
export const melodyFile = (id: string): URL => new URL(`../files/${id}.mid`, import.meta.url);

export async function readMelodyFile(id: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(melodyFile(id)));
}
