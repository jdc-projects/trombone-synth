import { parseMelody } from '@trombone-synth/performance';
import { describe, expect, it } from 'vitest';

import { CATALOG, readMelodyFile } from '../src/index.ts';
import { MELODIES } from './melodies.ts';

describe('melody library', () => {
  it('lists every generated melody exactly once', () => {
    const generated = CATALOG.filter(({ group }) => group === 'generated').map(({ id }) => id);

    expect(generated.toSorted()).toEqual(Object.keys(MELODIES).toSorted());
    expect(new Set(CATALOG.map(({ id }) => id)).size).toBe(CATALOG.length);
  });

  it.each(Object.entries(MELODIES))(
    'has %s as committed (run `npm run generate`)',
    async (id, generate) => {
      expect(await readMelodyFile(id)).toEqual(generate());
    },
  );

  it.each(CATALOG.map(({ id }) => id))('keeps %s to one line under 60 s', async (id) => {
    const { notes, duration } = parseMelody(await readMelodyFile(id));

    expect(notes.length).toBeGreaterThan(0);
    expect(duration).toBeLessThanOrEqual(60);
  });

  it('slides with long pitch bends in the showcase', async () => {
    const { bends } = parseMelody(await readMelodyFile('slide-showcase'));

    expect(Math.max(...bends.map(({ semitones }) => Math.abs(semitones)))).toBeCloseTo(12, 1);
  });
});
