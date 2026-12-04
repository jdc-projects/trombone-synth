/**
 * Write what the model evaluation renders from, using the app's own code: every library melody's
 * curves for every deployed voice, converted as the API converts them, and its sampled trombone,
 * rendered as the browser renders it.
 *
 *   evaluation-inputs.ts <models folder> <output folder>
 *
 * The output holds `index.json` and, for each melody, `<melody>/<voice>.json` and
 * `<melody>/sampled.wav`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { manifestSchema, type VoiceManifest } from '@trombone-synth/contracts';
import { CATALOG, readMelodyFile } from '@trombone-synth/library';
import { encodeWav, parseMelody, perform } from '@trombone-synth/performance';
import { renderSampled, SAMPLE_RATE } from '@trombone-synth/performance/sampled';
import { SoundBankLoader } from 'spessasynth_core';

const [models, out] = process.argv.slice(2);
if (!models || !out) throw new Error('Usage: evaluation-inputs.ts <models folder> <output folder>');

const manifests = await Promise.all(
  ['professional', 'mine'].map(async (model) =>
    manifestSchema.parse(
      JSON.parse(await readFile(path.join(models, model, 'manifest.json'), 'utf8')),
    ),
  ),
);
const voices: VoiceManifest[] = manifests.flatMap((manifest) => manifest.voices);

const bank = await readFile(new URL('../public/soundfonts/trombone.sf3', import.meta.url));
const soundBank = SoundBankLoader.fromArrayBuffer(
  bank.buffer.slice(bank.byteOffset, bank.byteOffset + bank.byteLength),
);

async function write(id: string, root: string): Promise<void> {
  const melody = parseMelody(await readMelodyFile(id));
  const folder = path.join(root, id);
  await mkdir(folder, { recursive: true });
  const sampled = encodeWav(await renderSampled(melody, soundBank), SAMPLE_RATE);
  await Promise.all([
    ...voices.map((voice) =>
      writeFile(path.join(folder, `${voice.id}.json`), JSON.stringify(perform(melody, voice))),
    ),
    writeFile(path.join(folder, 'sampled.wav'), new Uint8Array(sampled)),
  ]);
  console.log(`${id}: curves for ${String(voices.length)} voices and the sampled trombone`);
}

await Promise.all(CATALOG.map(({ id }) => write(id, out)));

const index = {
  melodies: CATALOG.map(({ id, group }) => ({ id, group })),
  voices: voices.map(({ id }) => id),
};
await writeFile(path.join(out, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
