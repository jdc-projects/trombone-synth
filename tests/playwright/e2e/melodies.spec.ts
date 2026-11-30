import { expect, test } from '@playwright/test';
import { renderSchema } from '@trombone-synth/contracts';
import { fundamentalHz, midiToHz } from '@trombone-synth/performance';
import { midiFile, note } from '@trombone-synth/performance/writing';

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

test('shows the curves for a library melody, slides intact, without leaving the range', async ({
  page,
}) => {
  const render = page.waitForResponse('**/api/v1/renders');
  await page.goto('/');
  await page.getByRole('radio', { name: /Slide showcase/ }).check();
  await page.getByRole('radio', { name: 'Professional model' }).check();

  // The first status is the notes notice; the model's progress has its own.
  await expect(page.getByRole('main').getByRole('status').first()).toHaveText(
    'Every note is within this voice’s range.',
  );
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
  const { curves } = renderSchema.parse(await (await render).json());
  const at = (time: number) => curves.f0Hz[Math.round(time * curves.frameRate)] ?? 0;
  expect(at(0.2) / midiToHz(46)).toBeCloseTo(1, 2);
  expect(at(1.33) / midiToHz(49)).toBeCloseTo(1, 1);
  expect(at(2.2) / midiToHz(52)).toBeCloseTo(1, 2);
});

test('moves an uploaded melody into range and says so', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/Or use your own MIDI file/).setInputFiles({
    name: 'high.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(midiFile([[...note(0, 480, 96), ...note(480, 480, 60)]])),
  });
  await page.getByRole('radio', { name: 'My model' }).check();

  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    '1 note moved by octaves to fit this voice’s range.',
  );
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
});
