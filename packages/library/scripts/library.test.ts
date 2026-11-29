import { readFile } from 'node:fs/promises';

import { parseMelody } from '@trombone-synth/performance';
import { parseMidi } from 'midi-file';
import { describe, expect, it } from 'vitest';

import { CATALOG, readMelodyFile } from '../src/index.ts';
import { MELODIES } from './melodies.ts';
import { partFile } from './parts.ts';
import { clickTrack, fingerprint, parseMusic, tunePart } from './score.ts';
import { PUBLIC_DOMAIN_TUNES, TEST_TUNES } from './tunes.ts';

// Tenor trombone, E2 to B♭4: the author confirms what they can play before recording.
const LOWEST = 40;
const HIGHEST = 70;
const SLIDE_SEMITONES = 6;

describe('melody library', () => {
  it('lists every melody exactly once', () => {
    expect(CATALOG.map(({ id }) => id).toSorted()).toEqual(Object.keys(MELODIES).toSorted());
    expect(new Set(CATALOG.map(({ id }) => id)).size).toBe(CATALOG.length);
  });

  it.each([
    ['test', TEST_TUNES],
    ['public-domain', PUBLIC_DOMAIN_TUNES],
  ])('titles the %s tunes as their source does', (group, tunes) => {
    const listed = CATALOG.filter((entry) => entry.group === group);

    expect(listed.map(({ id, title }) => [id, title])).toEqual(
      tunes.map(({ id, title }) => [id, title]),
    );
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

  it('overlaps notes only in the legato phrase among the generated melodies', async () => {
    for (const { id } of CATALOG.filter(({ group }) => group === 'generated')) {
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

describe.each(TEST_TUNES)('test tune $id', (tune) => {
  const read = async () => parseMelody(await readMelodyFile(tune.id));

  it('lasts 30–45 s within tenor trombone range', async () => {
    const { notes, bends, duration } = await read();
    const pitches = notes.map(({ pitch }) => pitch);
    const bent = bends.map(({ semitones }) => Math.abs(semitones));

    expect(duration).toBeGreaterThanOrEqual(30);
    expect(duration).toBeLessThanOrEqual(45);
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(LOWEST);
    expect(Math.max(...pitches)).toBeLessThanOrEqual(HIGHEST);
    expect(Math.max(...bent)).toBeLessThanOrEqual(SLIDE_SEMITONES);
  });

  it('has its part and click track as committed (run `npm run generate`)', async () => {
    expect(await readFile(partFile(tune.id, '.ly'), 'utf8')).toBe(tunePart(tune));
    expect(new Uint8Array(await readFile(partFile(tune.id, '-click.wav')))).toEqual(
      clickTrack(tune),
    );
  });

  it('has a PDF engraved from the current part (run `npm run engrave`)', async () => {
    const pdf = await readFile(partFile(tune.id, '.pdf'), 'latin1');

    const keywords = /<pdf:Keywords>(.*?)<\/pdf:Keywords>/.exec(pdf)?.[1];

    expect(keywords).toBe(`source ${fingerprint(tune)}`);
  });

  it('plays one note at a time, overlapping only where the part slurs', async () => {
    const file = await readMelodyFile(tune.id);
    const written = parseMidi(file)
      .tracks.flatMap((track) => {
        let tick = 0;
        return track.map((event) => ({ ...event, tick: (tick += event.deltaTime) }));
      })
      .filter((event) => event.type === 'noteOn' || event.type === 'noteOff');
    let sounding = 0;
    let most = 0;
    for (const event of written) {
      sounding += event.type === 'noteOn' ? 1 : -1;
      most = Math.max(most, sounding);
    }
    const slurred = parseMusic(tune.music, tune.beatsPerBar).filter((event) => event.slurred);
    const { notes } = await read();

    expect(most).toBeLessThanOrEqual(2);
    expect(notes.filter(({ legato }) => legato)).toHaveLength(slurred.length);
  });

  it('ends within its click track', async () => {
    const { duration } = await read();
    const click = new DataView(clickTrack(tune).buffer);
    const clickSeconds = click.getUint32(40, true) / 2 / click.getUint32(24, true);
    const countIn = (tune.beatsPerBar * 60) / tune.bpm;

    expect(duration + countIn).toBeLessThanOrEqual(clickSeconds);
    expect(duration + countIn).toBeGreaterThan(clickSeconds - countIn);
  });
});

it('slides twice in the lyrical tune and is detached and accented in the rhythmic one', async () => {
  const lyrical = parseMelody(await readMelodyFile('low-tide'));
  const rhythmic = parseMelody(await readMelodyFile('clockwork'));
  // Each slide ends by returning the bend to centre.
  const slides = lyrical.bends.filter(
    ({ semitones }, index) => semitones === 0 && (lyrical.bends[index - 1]?.semitones ?? 0) !== 0,
  );

  expect(slides).toHaveLength(2);
  expect(rhythmic.notes.filter(({ legato }) => legato)).toEqual([]);
  expect(new Set(rhythmic.notes.map(({ velocity }) => velocity)).size).toBeGreaterThan(2);
});
