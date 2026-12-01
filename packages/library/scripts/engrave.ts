/** Engrave the test-tune parts and the recording session booklet with LilyPond, which must be the version the parts declare. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { partFile } from './parts.ts';
import { LILYPOND_VERSION } from './score.ts';
import { SESSION_BOOKLET } from './session.ts';
import { TEST_TUNES } from './tunes.ts';

const version = execFileSync('lilypond', ['--version'], { encoding: 'utf8' });
if (!version.startsWith(`GNU LilyPond ${LILYPOND_VERSION} `)) {
  throw new Error(`Install LilyPond ${LILYPOND_VERSION}; found ${version.split('\n')[0] ?? ''}`);
}
for (const id of [...TEST_TUNES.map((tune) => tune.id), SESSION_BOOKLET]) {
  const output = fileURLToPath(partFile(id, ''));
  execFileSync('lilypond', ['--silent', '-o', output, fileURLToPath(partFile(id, '.ly'))]);
}
