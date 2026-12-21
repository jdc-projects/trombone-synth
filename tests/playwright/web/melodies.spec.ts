import { expect, test } from '@playwright/test';

import { readWav } from '../shared/audio.ts';
import { expectAccessible } from '../shared/a11y.ts';
import { serveLibrary } from '../shared/library.ts';
import { pick, position } from '../shared/studio.ts';

// Next.js adds its own empty route announcer with the alert role, outside <main>.

test('offers the library grouped, and asks for a choice first', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Hear a melody on a modelled trombone',
  );
  await expect(page.getByRole('link', { name: 'Trombone Synth' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Exercises' })).toContainText('F major arpeggio');
  await expect(page.getByRole('radio', { name: 'F major arpeggio (4 s)' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Tunes' })).toContainText('Broken file');
  await expect(page.getByText('Choose a melody to hear it.')).toBeVisible();
  await expectAccessible(page);
});

test('shows a melody’s source and licence', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);

  await expect(page.getByRole('heading', { level: 2, name: /F major arpeggio/ })).toBeVisible();
  await page.getByRole('button', { name: 'About this melody' }).click();
  await expect(page.getByRole('dialog', { name: 'About this melody' })).toContainText(
    'Licence: GPL-3.0-only.',
  );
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

  await expect(page.getByRole('status', { name: 'Loading melodies…' })).toBeVisible();
  await expectAccessible(page);
  releaseList();

  await pick(page, /F major arpeggio/);
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Preparing F major arpeggio…',
  );
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await expectAccessible(page);
  releaseMidi();

  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expectAccessible(page);
});

test('keeps Pause working while a download is made during playback', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  await download;

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('plays the sine wave, pauses it, and plays it to the end', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect.poll(() => position(page)).toBeGreaterThan(0.5);

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  // Paused where it got to, not back at the start.
  expect(await position(page)).toBeGreaterThan(0.5);
  // Checked while paused: on a slow machine the scan outlasts the 4 s melody.
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({
    timeout: 10_000,
  });
  expect(await position(page)).toBe(0);
});

test('the space bar plays and pauses', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await page.getByRole('heading', { level: 1 }).click();

  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('seeks with the position slider', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  const slider = page.getByRole('slider', { name: 'Position' });
  await expect(slider).toBeEnabled();

  await slider.focus();
  await page.keyboard.press('End');

  await expect.poll(() => position(page)).toBeGreaterThan(4);
  await expect(slider).toHaveAttribute('aria-valuetext', /seconds/);
});

test('downloads the sine wave as audio', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);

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
  await pick(page, /Broken file/);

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
  await pick(page, /F major arpeggio/);
  await pick(page, /Sampled trombone/);
  await expect(page.getByText(/standard General MIDI trombone/)).toBeVisible();

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // Paused before the scan, which on a slow runner can outlast the 5 s melody and its Pause button.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expectAccessible(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const file = await download;

  expect(file.suggestedFilename()).toBe('f-major-arpeggio-sampled-trombone.wav');
  const { rate, samples } = await readWav(file);
  expect(rate).toBe(48_000);
  // The melody plus a second for the last note to die away.
  expect(samples.length / rate).toBeCloseTo(5.28, 1);
  // Only the library, which voices are trained and which renders are already kept, none of which
  // starts a render: the audio is made in the browser.
  const api = requests.filter((path) => path.startsWith('/api/'));
  expect(
    api.every((path) => /^\/api\/v1\/(melodies|voices|renders\/kept$|renders\/lookup$)/.test(path)),
  ).toBe(true);
  expect(api).not.toContain('/api/v1/renders');
  expect(requests).toContain('/soundfonts/trombone.sf3');
});

test('switching source carries on playing from the same moment', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await expect(page.getByRole('radio', { name: /Sampled trombone/ })).toHaveAccessibleDescription(
    'Ready',
  );
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(1);

  const before = await position(page);
  const started = Date.now();
  await pick(page, /Sampled trombone/);

  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  const after = await position(page);
  // Playing on from where it was: no further on than the time the switch took, however slow the
  // machine, and nowhere near a restart from the beginning.
  const elapsed = (Date.now() - started) / 1000;
  expect(after).toBeGreaterThanOrEqual(before);
  expect(after).toBeLessThan(before + elapsed + 0.5);
});

test('keeps the choices in the address, so a reload restores them', async ({ page }) => {
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await pick(page, /Sampled trombone/);
  await expect(page).toHaveURL(/\?melody=f-major-arpeggio&source=sampled-trombone$/);

  await page.reload();

  await expect(page.getByRole('radio', { name: /F major arpeggio/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Sampled trombone/ })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
});

test('explains a sampled trombone that cannot be loaded', async ({ page }) => {
  await serveLibrary(page);
  await page.route('**/soundfonts/trombone.sf3', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await pick(page, /Sampled trombone/);

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Could not load the sampled trombone.',
  );
  await expectAccessible(page);
});

test('keeps the player in view on a laptop screen once a melody is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await serveLibrary(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);

  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeInViewport();
  await expect(page.getByRole('radio', { name: /Sampled trombone/ })).toBeAttached();
  await expect(page.getByRole('button', { name: 'Download' })).toBeInViewport();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('docks a player at the foot of the screen once a melody is chosen', async ({ page }) => {
    await serveLibrary(page);
    await page.goto('/');
    await pick(page, /F major arpeggio/);

    const play = page
      .getByRole('region', { name: 'Docked player' })
      .getByRole('button', { name: 'Play', exact: true });
    await expect(play).toBeEnabled();
    await expect(play).toBeInViewport();
    await expectAccessible(page);

    await page.getByRole('button', { name: /^Show the player/ }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: /F major arpeggio/ }),
    ).toBeInViewport();
  });
});
