import { parseMelody } from '@trombone-synth/performance';
import { parseMidi } from 'midi-file';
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
    const file = await readMelodyFile(id);
    const { notes, duration } = parseMelody(file);
    const written = parseMidi(file)
      .tracks.flat()
      .filter(({ type }) => type === 'noteOn');

    // Every written note survives the one-note-at-a-time rule, so none was a chord.
    expect(notes).toHaveLength(written.length);
    expect(duration).toBeLessThanOrEqual(60);
  });

  it('overlaps notes only in the legato phrase', async () => {
    for (const { id } of CATALOG) {
      const { notes } = parseMelody(await readMelodyFile(id));
      const legato = notes.filter((note) => note.legato).length;

      expect(legato).toBe(id === 'legato-phrase' ? notes.length - 1 : 0);
    }
  });

  it('slides with long pitch bends in the showcase', async () => {
    const { bends } = parseMelody(await readMelodyFile('slide-showcase'));

    expect(Math.max(...bends.map(({ semitones }) => Math.abs(semitones)))).toBeCloseTo(12, 1);
  });
});
