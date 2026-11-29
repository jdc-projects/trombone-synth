import { expect, test } from '@playwright/test';
import { fundamentalHz, midiToHz } from '@trombone-synth/performance';

import { frequencyAt, readWav } from '../shared/audio.ts';
import { expectAccessible } from '../shared/a11y.ts';

test('plays a library melody through the proxy, slides intact', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /Slide showcase/ }).check();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Playing Slide showcase');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Stop' }).click();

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
  const tune = page.getByRole('radio', { name: /Low Tide/ });
  await expect(page.getByRole('group', { name: 'Test tunes' })).toContainText('Clockwork');
  await expect(tune).toHaveAccessibleDescription(/Written for this project.*GPL-3.0-only/);
  await tune.check();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const audio = await readWav(await download);

  // Bar 4 at 72 bpm: C3 for a beat from 10 s, sliding to F3 on the beat at 11.67 s.
  expect(frequencyAt(audio, 10.4)).toBeCloseTo(midiToHz(48), -1);
  expect(frequencyAt(audio, 12.2)).toBeCloseTo(midiToHz(53), -1);
});

test('plays the slide showcase on the sampled trombone, slides intact', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /Slide showcase/ }).check();
  await page.getByRole('radio', { name: 'Sampled trombone' }).check();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Playing Slide showcase');
  await page.getByRole('button', { name: 'Stop' }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const { rate, samples } = await readWav(await download);

  // B♭2 held for a beat, then slid up six semitones to E3 over two beats at 90 bpm.
  const pitch = (time: number) => fundamentalHz(samples, rate, time);
  expect(pitch(0.2) / midiToHz(46)).toBeCloseTo(1, 1);
  expect(pitch(1.3) / midiToHz(49)).toBeCloseTo(1, 1);
  expect(pitch(2.2) / midiToHz(52)).toBeCloseTo(1, 1);
});
