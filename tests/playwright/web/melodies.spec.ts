import { expect, test, type Page } from '@playwright/test';
import type { Melody } from '@trombone-synth/contracts';
import { readMelodyFile } from '@trombone-synth/library';

import { readWav } from '../shared/audio.ts';
import { expectAccessible } from '../shared/a11y.ts';

const melodies: Melody[] = [
  {
    id: 'f-major-arpeggio',
    title: 'F major arpeggio',
    group: 'generated',
    source: 'Generated',
    licence: 'GPL-3.0-only',
    durationSeconds: 4.28,
  },
  {
    id: 'broken',
    title: 'Broken file',
    group: 'public-domain',
    source: 'Test',
    licence: 'Test',
    durationSeconds: 1,
  },
];

/** Serve the library, holding responses back until released, to see loading states. */
async function serveLibrary(page: Page, hold: { list?: Promise<void>; midi?: Promise<void> } = {}) {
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

// Next.js adds its own empty route announcer with the alert role, outside <main>.

test('offers the library grouped, and asks for a choice first', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trombone Synth');
  await expect(page.getByRole('group', { name: 'Exercises' })).toContainText(
    'F major arpeggio (4 s)',
  );
  await expect(page.getByRole('radio', { name: /F major arpeggio/ })).toHaveAccessibleDescription(
    'Generated. Licence: GPL-3.0-only.',
  );
  await expect(page.getByRole('group', { name: 'Tunes' })).toContainText('Broken file');
  await expect(page.getByText('Choose a melody to hear it.')).toBeVisible();
  await expectAccessible(page);
});

test('shows accessible progress while the library and a melody load', async ({ page }) => {
  let releaseList = () => {};
  let releaseMidi = () => {};
  await serveLibrary(page, {
    list: new Promise((resolve) => (releaseList = resolve)),
    midi: new Promise((resolve) => (releaseMidi = resolve)),
  });
  await page.goto('/');

  await expect(page.getByRole('main').getByRole('status')).toHaveText('Loading melodies…');
  await expectAccessible(page);
  releaseList();

  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Preparing F major arpeggio…',
  );
  await expectAccessible(page);
  releaseMidi();

  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expectAccessible(page);
});

test('keeps Stop working while a download is prepared during playback', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();

  await page.getByRole('button', { name: 'Play' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  await download;

  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('');
});

test('plays the pitch reference, stops it, and plays it to the end', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Playing F major arpeggio');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('main').getByRole('status')).toHaveText('');
});

test('downloads the pitch reference as audio', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const file = await download;

  expect(file.suggestedFilename()).toBe('f-major-arpeggio-pitch-reference.wav');
  const { rate, samples } = await readWav(file);
  expect(rate).toBe(48_000);
  expect(samples.length / rate).toBeCloseTo(4.31, 1);
  expect(samples.reduce((peak, sample) => Math.max(peak, sample), 0)).toBeGreaterThan(0.2);
});

test('explains a melody that cannot be read', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /Broken file/ }).check();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Could not read this melody.');
  await expectAccessible(page);
});

test('explains a failed library request', async ({ page }) => {
  await page.route('**/api/v1/melodies', (route) => route.fulfill({ status: 500 }));
  await page.goto('/');

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Could not load the melodies.',
  );
  await expectAccessible(page);
});

test('plays and downloads the sampled trombone without asking the API for audio', async ({
  page,
}) => {
  await serveLibrary(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'Sampled trombone' }).check();
  await expect(page.getByRole('radio', { name: 'Sampled trombone' })).toHaveAccessibleDescription(
    /General MIDI soundfont trombone/,
  );

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Playing F major arpeggio');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Stop' }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const file = await download;

  expect(file.suggestedFilename()).toBe('f-major-arpeggio-sampled-trombone.wav');
  const { rate, samples } = await readWav(file);
  expect(rate).toBe(48_000);
  // The melody plus a second for the last note to die away.
  expect(samples.length / rate).toBeCloseTo(5.28, 1);
  // Only the melody list and the MIDI file: the audio is made in the browser.
  const api = new Set(requests.filter((path) => path.startsWith('/api/')));
  expect([...api].toSorted()).toEqual([
    '/api/v1/melodies',
    '/api/v1/melodies/f-major-arpeggio/midi',
  ]);
  expect(requests).toContain('/soundfonts/trombone.sf3');
});

test('switching source stops the sound and prepares the new one', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();

  await page.getByRole('radio', { name: 'Sampled trombone' }).check();

  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('');
});

test('explains a sampled trombone that cannot be loaded', async ({ page }) => {
  await serveLibrary(page);
  await page.route('**/soundfonts/trombone.sf3', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'Sampled trombone' }).check();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Could not load the sampled trombone.',
  );
  await expectAccessible(page);
});
