import { writeFile } from 'node:fs/promises';

import { melodyFile } from '../src/index.ts';
import { MELODIES } from './melodies.ts';
import { partFile } from './parts.ts';
import { clickTrack, tunePart } from './score.ts';
import { SESSION_BOOKLET, sessionBooklet } from './session.ts';
import { TEST_TUNES } from './tunes.ts';

for (const [id, generate] of Object.entries(MELODIES)) {
  await writeFile(melodyFile(id), generate());
}
for (const tune of TEST_TUNES) {
  await writeFile(partFile(tune.id, '.ly'), tunePart(tune));
  await writeFile(partFile(tune.id, '-click.wav'), clickTrack(tune));
}
await writeFile(partFile(SESSION_BOOKLET, '.ly'), sessionBooklet());
