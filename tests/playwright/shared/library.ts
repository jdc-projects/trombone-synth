import type { Page } from '@playwright/test';
import type { Melody } from '@trombone-synth/contracts';
import { readMelodyFile } from '@trombone-synth/library';

const melodies: Melody[] = [
  {
    id: 'f-major-arpeggio',
    title: 'F major arpeggio',
    group: 'generated',
    source: 'Generated',
    licence: 'GPL-3.0-only',
    durationSeconds: 4.28,
    recordings: [],
  },
  {
    id: 'broken',
    title: 'Broken file',
    group: 'public-domain',
    source: 'Test',
    licence: 'Test',
    durationSeconds: 1,
    recordings: [],
  },
];

/** Serve the library, holding responses back until released, to see loading states. */
export async function serveLibrary(
  page: Page,
  hold: { list?: Promise<void>; midi?: Promise<void> } = {},
) {
  await page.route('**/api/v1/melodies', async (route) => {
    await hold.list;
    await route.fulfill({ json: { melodies } });
  });
  const midi = Buffer.from(await readMelodyFile('f-major-arpeggio'));
  await page.route('**/api/v1/melodies/f-major-arpeggio/midi', async (route) => {
    await hold.midi;
    await route.fulfill({ body: midi, contentType: 'audio/midi' });
  });
  await page.route('**/api/v1/melodies/broken/midi', (route) =>
    route.fulfill({ body: 'not midi', contentType: 'audio/midi' }),
  );
}
