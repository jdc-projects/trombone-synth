/**
 * Extract the General MIDI trombone from FluidR3Mono (MIT) into the small sound bank the app serves.
 * The source is pinned by commit and checksum, so the output is reproducible.
 */
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

import { SoundBankLoader } from 'spessasynth_core';

const SOURCE =
  'https://raw.githubusercontent.com/musescore/MuseScore/1a4bd0feb9378cd145418dbcb40246980ca1013d/share/sound/FluidR3Mono_GM.sf3';
const SHA256 = '2aacd036d7058d40a371846ef2f5dc5f130d648ab3837fe2626591ba49a71254';
const TROMBONE_PROGRAM = 57;
const OUTPUT = new URL('../public/soundfonts/trombone.sf2', import.meta.url);

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`Download failed: ${String(response.status)}`);
const source = await response.arrayBuffer();
const digest = createHash('sha256').update(new Uint8Array(source)).digest('hex');
if (digest !== SHA256) throw new Error(`Unexpected checksum ${digest}`);

const bank = SoundBankLoader.fromArrayBuffer(source);
const isTrombone = (preset: (typeof bank.presets)[number]) =>
  preset.program === TROMBONE_PROGRAM && preset.bankMSB === 0 && preset.bankLSB === 0;
for (const preset of bank.presets.filter((preset) => !isTrombone(preset))) {
  bank.deletePreset(preset);
}
bank.removeUnusedElements();
await writeFile(OUTPUT, new Uint8Array(bank.writeSF2()));
