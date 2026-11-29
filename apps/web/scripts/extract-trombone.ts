/**
 * Extract the General MIDI trombone from FluidR3Mono 2.305 (MIT) into the small sound bank the app
 * serves, keeping its compressed samples. The source is pinned by commit and checksum, so the output
 * is reproducible.
 */
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

import { SoundBankLoader } from 'spessasynth_core';

const SOURCE =
  'https://raw.githubusercontent.com/musescore/MuseScore/942e26b261d7439d883debdf4dba241f1186d28c/share/sound/FluidR3Mono_GM.sf3';
const SHA256 = 'bac3363e097d182d2659db2e84a00f1c68d6c712181addc77c9f51da23a24897';
const TROMBONE_PROGRAM = 57;
const OUTPUT = new URL('../public/soundfonts/trombone.sf3', import.meta.url);

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`Download failed: ${String(response.status)}`);
const source = await response.arrayBuffer();
const digest = createHash('sha256').update(new Uint8Array(source)).digest('hex');
if (digest !== SHA256) throw new Error(`Unexpected checksum ${digest}`);

const bank = SoundBankLoader.fromArrayBuffer(source);
const isTrombone = (preset: (typeof bank.presets)[number]) =>
  preset.program === TROMBONE_PROGRAM &&
  preset.bankMSB === 0 &&
  preset.bankLSB === 0 &&
  !preset.isGMGSDrum;
for (const preset of bank.presets.filter((preset) => !isTrombone(preset))) {
  bank.deletePreset(preset);
}
bank.removeUnusedElements();
await writeFile(OUTPUT, new Uint8Array(bank.writeSF2()));
