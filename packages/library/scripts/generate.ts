import { writeFile } from 'node:fs/promises';

import { melodyFile } from '../src/index.ts';
import { MELODIES } from './melodies.ts';

for (const [id, generate] of Object.entries(MELODIES)) {
  await writeFile(melodyFile(id), generate());
}
