import { expect, test, type Page } from '@playwright/test';
import type { Render } from '@trombone-synth/contracts';
import { midiFile, note } from '@trombone-synth/performance/writing';

import { expectAccessible } from '../shared/a11y.ts';
import { serveLibrary } from '../shared/library.ts';

/** Two seconds of A3 rising and falling, at 250 frames a second. */
const render: Render = {
  curves: {
    frameRate: 250,
    f0Hz: Array.from({ length: 500 }, () => 220),
    loudnessDb: Array.from(
      { length: 500 },
      (_, frame) => -80 + 60 * Math.sin((frame / 500) * Math.PI),
    ),
  },
  notesMoved: 2,
  notesClamped: 0,
  job: null,
};

/** Answer render requests, keeping each body to check what was asked. */
async function serveRenders(
  page: Page,
  answer: { status: number; json: unknown } = { status: 200, json: render },
) {
  const bodies: unknown[] = [];
  await page.route('**/api/v1/renders', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill(answer);
  });
  return bodies;
}

const upload = (page: Page, name: string, bytes: Uint8Array) =>
  page.getByLabel(/Or use your own MIDI file/).setInputFiles({
    name,
    mimeType: 'audio/midi',
    buffer: Buffer.from(bytes),
  });

test('shows the curves the professional model receives and the notes moved', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'Professional model' }).check();

  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    '2 notes moved by octaves to fit this voice’s range.',
  );
  const figure = page.getByRole('figure', { name: /Curves sent to the model/ });
  await expect(figure).toContainText('2.0 s at 250 frames a second.');
  await expect(figure.locator('.recharts-line')).toHaveCount(2);
  await expectAccessible(page);

  await figure.getByText('The curves as a table, every 0.1 s').click();
  await expect(figure.getByRole('row')).toHaveCount(21);
  await expect(figure.getByRole('row', { name: '1.0 s' })).toContainText('220.00');
  await expectAccessible(page);
  expect(bodies).toEqual([{ voice: 'professional', melody: 'f-major-arpeggio' }]);
});

test('asks for the voice chosen for my model', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'My model' }).check();
  await expect(page.getByRole('figure')).toBeVisible();

  await page
    .getByRole('group', { name: 'Voice' })
    .getByRole('radio', { name: 'Harmon mute' })
    .check();

  await expect(page.getByRole('figure')).toBeVisible();
  await expectAccessible(page);
  expect(bodies).toEqual([
    { voice: 'open', melody: 'f-major-arpeggio' },
    { voice: 'harmon', melody: 'f-major-arpeggio' },
  ]);
});

test('plays an uploaded file and sends it to the model as base64', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  const midi = midiFile([note(0, 480, 60)]);
  await page.goto('/');
  await upload(page, 'my tune.mid', midi);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Playing my tune.mid');
  await page.getByRole('button', { name: 'Stop' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('my-tune-pitch-reference.wav');

  await page.getByRole('radio', { name: 'Professional model' }).check();
  await expect(page.getByRole('figure')).toBeVisible();
  expect(bodies).toEqual([
    { voice: 'professional', midiBase64: Buffer.from(midi).toString('base64') },
  ]);
});

test('explains an upload that is not MIDI, before sending anything', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/');
  await upload(page, 'notes.mid', new TextEncoder().encode('not midi'));

  await expect(page.getByRole('main').getByRole('alert')).toContainText('Not a readable MIDI file');
  await expect(page.getByText('Choose a melody to hear it.')).toBeVisible();
  await expectAccessible(page);
  expect(bodies).toEqual([]);
});

test('says why the API refused a melody', async ({ page }) => {
  await serveLibrary(page);
  await serveRenders(page, {
    status: 422,
    json: { statusCode: 422, message: 'The melody must last at most 60 s.' },
  });
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'Professional model' }).check();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'This melody cannot be rendered: The melody must last at most 60 s.',
  );
  await expectAccessible(page);
});

test('offers a retry when curves cannot be prepared', async ({ page }) => {
  await serveLibrary(page);
  await serveRenders(page, { status: 500, json: { statusCode: 500, message: 'Internal' } });
  await page.goto('/');
  await page.getByRole('radio', { name: /F major arpeggio/ }).check();
  await page.getByRole('radio', { name: 'Professional model' }).check();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Could not prepare this melody for the model.',
  );
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expectAccessible(page);
});
