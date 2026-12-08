import { expect, test } from '@playwright/test';
import { renderSchema } from '@trombone-synth/contracts';
import { fundamentalHz, midiToHz } from '@trombone-synth/performance';
import { midiFile, note } from '@trombone-synth/performance/writing';

import { frequencyAt, readWav } from '../shared/audio.ts';
import { expectAccessible } from '../shared/a11y.ts';
import { pick, upload } from '../shared/studio.ts';
import { forgetRenderRates } from '../shared/valkey.ts';

test('plays a library melody through the proxy, slides intact', async ({ page }) => {
  await page.goto('/');
  await pick(page, /Slide showcase/);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const audio = await readWav(await download);

  // B♭2 held for a beat, then slid up six semitones to E3 over two beats at 90 bpm.
  expect(frequencyAt(audio, 0.2)).toBeCloseTo(midiToHz(46), -1);
  expect(frequencyAt(audio, 1.33)).toBeCloseTo(midiToHz(49), -1);
  expect(frequencyAt(audio, 2.2)).toBeCloseTo(midiToHz(52), -1);
});

test('offers the test tunes with their source, slides in the part intact', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Test tunes' })).toContainText('Clockwork');
  await pick(page, /Low Tide/);
  await expect(page.getByText('Written for this project')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const audio = await readWav(await download);

  // Bar 4 at 72 bpm: C3 for a beat from 10 s, sliding to F3 on the beat at 11.67 s.
  expect(frequencyAt(audio, 10.4)).toBeCloseTo(midiToHz(48), -1);
  expect(frequencyAt(audio, 12.2)).toBeCloseTo(midiToHz(53), -1);
});

test('plays the slide showcase on the sampled trombone, slides intact', async ({ page }) => {
  await page.goto('/');
  await pick(page, /Slide showcase/);
  await pick(page, /Sampled trombone/);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const { rate, samples } = await readWav(await download);

  // B♭2 held for a beat, then slid up six semitones to E3 over two beats at 90 bpm.
  const pitch = (time: number) => fundamentalHz(samples, rate, time);
  expect(pitch(0.2) / midiToHz(46)).toBeCloseTo(1, 1);
  expect(pitch(1.3) / midiToHz(49)).toBeCloseTo(1, 1);
  expect(pitch(2.2) / midiToHz(52)).toBeCloseTo(1, 1);
});

test('shows the curves for a library melody, slides intact, without leaving the range', async ({
  page,
}) => {
  const render = page.waitForResponse('**/api/v1/renders');
  await page.goto('/');
  await pick(page, /Slide showcase/);
  await pick(page, /Professional model/);
  await page.getByRole('button', { name: 'Render' }).click();

  // Shown once the render answers, which can wait behind another test's render on the one worker.
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    'Every note is within this voice’s range.',
    { timeout: 60_000 },
  );
  await page.getByRole('button', { name: 'What the model hears' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
  const { curves } = renderSchema.parse(await (await render).json());
  const at = (time: number) => curves.f0Hz[Math.round(time * curves.frameRate)] ?? 0;
  expect(at(0.2) / midiToHz(46)).toBeCloseTo(1, 2);
  expect(at(1.33) / midiToHz(49)).toBeCloseTo(1, 1);
  expect(at(2.2) / midiToHz(52)).toBeCloseTo(1, 2);
});

test('moves an uploaded melody into each voice’s own range and says so', async ({ page }) => {
  // Three real renders, each allowed a minute below, on runners far slower than a laptop.
  test.setTimeout(4 * 60_000);
  await page.goto('/');
  // C7, far above every voice, then C3, below the cup's stand-in, which starts at E3.
  await upload(page, 'wide.mid', midiFile([[...note(0, 480, 96), ...note(480, 480, 48)]]));
  await pick(page, /My model/);

  const status = page.getByRole('main').getByRole('status');
  for (const [voice, moved] of [
    ['Open', '1 note'],
    ['Cup mute', '2 notes'],
    ['Harmon mute', '1 note'],
  ] as const) {
    await pick(page, voice);
    forgetRenderRates();
    await page.getByRole('button', { name: 'Render' }).click();
    await expect(status).toContainText(`${moved} moved by octaves to fit this voice’s range.`, {
      timeout: 60_000,
    });
  }
  // A trained voice's curves are folded away until asked for.
  await page.getByRole('button', { name: 'What the model hears' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
});

test('offers my real recording of a test tune, starting with the melody', async ({ page }) => {
  await page.goto('/');
  await pick(page, /Slide showcase/);
  // Only the test tunes were recorded.
  await expect(page.getByRole('radio', { name: /Real recording/ })).toHaveCount(0);

  await pick(page, /Low Tide/);
  await pick(page, /Real recording/);
  await pick(page, 'Cup mute');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('low-tide-recording-cup.wav');
  const { rate, samples } = await readWav(await download);
  // The whole tune, moved so the playing starts with the melody's first note, at once.
  expect(samples.length / rate).toBeGreaterThan(25);
  const opening = samples.slice(0, Math.round(0.1 * rate));
  expect(Math.max(...opening.map(Math.abs))).toBeGreaterThan(0.003);
});
