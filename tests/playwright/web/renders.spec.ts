import { expect, test, type Page } from '@playwright/test';
import type { Render } from '@trombone-synth/contracts';
import { midiFile, note } from '@trombone-synth/performance/writing';

import { expectAccessible } from '../shared/a11y.ts';
import { serveLibrary } from '../shared/library.ts';
import { pick, upload } from '../shared/studio.ts';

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

test('asks the professional model for nothing until Render is pressed', async ({ page }) => {
  // Three accessibility scans of the whole page, each several seconds on a busy runner.
  test.slow();
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await pick(page, /Professional model/);

  await expect(page.getByText('Hear this melody on the professional model')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Professional model/ })).toHaveAccessibleDescription(
    'Not rendered yet',
  );
  await expectAccessible(page);
  expect(bodies).toEqual([]);

  await page.getByRole('button', { name: 'Render' }).click();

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

test('asks for the voice chosen for my model, once each', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/');
  await pick(page, /F major arpeggio/);
  await pick(page, /My model/);
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();

  await pick(page, 'Harmon mute');
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);

  // Back to a voice already asked for: shown again without asking twice.
  await pick(page, 'Open');
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  expect(bodies).toEqual([
    { voice: 'open', melody: 'f-major-arpeggio' },
    { voice: 'harmon', melody: 'f-major-arpeggio' },
  ]);
  await expect(page).toHaveURL(/source=mine$/);
});

test('says when a voice has no trained model, and still shows its curves', async ({ page }) => {
  await serveLibrary(page);
  await serveRenders(page);
  await page.route('**/api/v1/voices', (route) =>
    route.fulfill({
      json: {
        voices: [
          {
            id: 'professional',
            name: 'Professional (open)',
            model: 'professional',
            modelVersion: 'm',
            variants: [{ id: 'default', modelVersion: 'm' }],
          },
          { id: 'open', name: 'Open', model: 'mine', modelVersion: null, variants: [] },
          { id: 'cup', name: 'Cup mute', model: 'mine', modelVersion: null, variants: [] },
          { id: 'harmon', name: 'Harmon mute', model: 'mine', modelVersion: null, variants: [] },
        ],
      },
    }),
  );
  await page.goto('/?melody=f-major-arpeggio&source=mine&voice=cup');

  await expect(page.getByRole('radio', { name: /My model/ })).toHaveAccessibleDescription(
    'Not trained yet',
  );
  await page.getByRole('button', { name: 'Show what it would hear' }).click();

  await expect(page.getByText(/There’s no audio/)).toBeVisible();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
});

test('asks for the size and training chosen, for either model', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  await page.goto('/?melody=f-major-arpeggio&source=professional');

  await pick(page, 'Larger');
  await pick(page, '90k steps');
  await expect(
    page.getByText('Hear this melody on the professional model (larger, trained longer)'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await expectAccessible(page);
  await expect(page).toHaveURL(/source=professional&variant=larger-longer$/);

  // The same variant of my model; then back to the default size, which is asked for apart.
  await pick(page, /My model/);
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  await pick(page, 'Default');
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();

  expect(bodies).toEqual([
    { voice: 'professional', variant: 'larger-longer', melody: 'f-major-arpeggio' },
    { voice: 'open', variant: 'larger-longer', melody: 'f-major-arpeggio' },
    { voice: 'open', variant: 'longer', melody: 'f-major-arpeggio' },
  ]);
  // A source that is not a model has no variant to choose.
  await pick(page, /Sine wave/);
  await expect(page.getByRole('radiogroup', { name: 'Size' })).toBeHidden();
  // Coming back to a model, the variant is still the one chosen.
  await pick(page, /Professional model/);
  await expect(page.getByRole('radio', { name: 'Larger' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: '90k steps' })).toBeChecked();
});

test('plays an uploaded file and sends it to the model as base64', async ({ page }) => {
  await serveLibrary(page);
  const bodies = await serveRenders(page);
  const midi = midiFile([note(0, 480, 60)]);
  await page.goto('/');
  await upload(page, 'my tune.mid', midi);

  await expect(page.getByRole('heading', { level: 2, name: 'my tune.mid' })).toBeVisible();
  await expect(page.getByText('Your file: my tune.mid')).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('my-tune-pitch-reference.wav');

  await pick(page, /Professional model/);
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByRole('figure', { name: /Curves sent to the model/ })).toBeVisible();
  expect(bodies).toEqual([
    { voice: 'professional', midiBase64: Buffer.from(midi).toString('base64') },
  ]);
  await expect(page).toHaveURL(/\/\?source=professional$/);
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
  await page.goto('/?melody=f-major-arpeggio&source=professional');
  await page.getByRole('button', { name: 'Render' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'This melody cannot be rendered: The melody must last at most 60 s.',
  );
  await expectAccessible(page);
});

test('offers a retry when curves cannot be prepared', async ({ page }) => {
  await serveLibrary(page);
  await serveRenders(page, { status: 500, json: { statusCode: 500, message: 'Internal' } });
  await page.goto('/?melody=f-major-arpeggio&source=professional');
  await page.getByRole('button', { name: 'Render' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Could not prepare this melody for the model.',
  );
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expectAccessible(page);
});

test('explains a cold start while the model renders', async ({ page }) => {
  await serveLibrary(page);
  const job = { id: 'held', status: 'starting', elapsedSeconds: 12 };
  await serveRenders(page, { status: 202, json: { ...render, job } });
  await page.route('**/api/v1/renders/held', (route) => route.fulfill({ json: job }));
  await page.goto('/?melody=f-major-arpeggio&source=professional');
  await page.getByRole('button', { name: 'Render' }).click();

  await expect(page.getByText('Starting the GPU')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText(/sleeps when nobody is using it/)).toBeVisible();
  await expect(page.getByRole('radio', { name: /Professional model/ })).toHaveAccessibleDescription(
    'Rendering',
  );
  await expectAccessible(page);
});
