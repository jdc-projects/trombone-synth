import { expect, test } from '@playwright/test';
import { renderJobSchema, renderSchema } from '@trombone-synth/contracts';

import { expectAccessible } from '../shared/a11y.ts';

// The stack serves the untrained fixture model through the Runpod SDK's local server, so this is
// the whole path a deployed render takes, without paying for one.
test('renders a library melody in the professional voice, to play and download', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /Legato phrase/ }).check();
  await page.getByRole('radio', { name: 'Professional model' }).check();

  const audio = page.getByLabel('The model’s render');
  await expect(audio).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Rendered by fixture.')).toBeVisible();
  await expectAccessible(page);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download the audio (FLAC)' }).click();
  const file = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of file) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe('fLaC');
});

test('serves the same render again from the cache', async ({ request }) => {
  // A melody the other test does not render, so the first request really renders.
  const body = { voice: 'professional', melody: 'f-major-arpeggio' };
  const start = async () =>
    renderSchema.parse(await (await request.post('/api/v1/renders', { data: body })).json()).job;
  const first = await start();
  await expect
    .poll(
      async () =>
        renderJobSchema.parse(
          await (await request.get(`/api/v1/renders/${first?.id ?? ''}`)).json(),
        ).status,
      { timeout: 60_000 },
    )
    .toBe('completed');

  expect((await start())?.status).toBe('completed');
});
