import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { partFile } from './parts.ts';
import {
  EXERCISES,
  SESSION_BOOKLET,
  SESSION_FILES,
  SESSION_VOICES,
  sessionBooklet,
  sessionFingerprint,
} from './session.ts';
import { TEST_TUNES } from './tunes.ts';

describe('recording session', () => {
  it('names every take once, in each voice’s folder or the test folder', () => {
    expect(new Set(SESSION_FILES).size).toBe(SESSION_FILES.length);
    expect(SESSION_FILES).toHaveLength(
      SESSION_VOICES.length * (EXERCISES.length + TEST_TUNES.length),
    );
    expect(SESSION_FILES).toContain('open/open_01_long-tones-pp.flac');
    expect(SESSION_FILES).toContain('harmon/harmon_09_free.flac');
    expect(SESSION_FILES).toContain('test/cup_low-tide.flac');
    for (const file of SESSION_FILES) {
      expect(file).toMatch(
        /^(open|cup|harmon)\/\1_\d\d_[a-z-]+\.flac$|^test\/(open|cup|harmon)_[a-z-]+\.flac$/,
      );
    }
  });

  it('plays each named note three times, at three levels, so it counts towards the range', () => {
    const named = EXERCISES.filter(({ named }) => named);
    expect(named.map(({ id }) => id)).toEqual(['long-tones-pp', 'long-tones-mf', 'long-tones-ff']);
    expect(new Set(named.map(({ named }) => named?.join(' '))).size).toBe(1);
  });

  it('has its booklet as committed (run `npm run generate`)', async () => {
    expect(await readFile(partFile(SESSION_BOOKLET, '.ly'), 'utf8')).toBe(sessionBooklet());
  });

  it('has a PDF engraved from the current booklet (run `npm run engrave`)', async () => {
    const pdf = await readFile(partFile(SESSION_BOOKLET, '.pdf'), 'latin1');

    const keywords = /<pdf:Keywords>(.*?)<\/pdf:Keywords>/.exec(pdf)?.[1];

    expect(keywords).toBe(`source ${sessionFingerprint()}`);
  });
});
