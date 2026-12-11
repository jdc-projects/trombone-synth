import { expect, test } from '@playwright/test';
import { renderJobSchema, renderSchema } from '@trombone-synth/contracts';

import { expectAccessible } from '../shared/a11y.ts';
import { pick } from '../shared/studio.ts';
import { valkey } from '../shared/valkey.ts';

// The stack serves the untrained fixture model through the Runpod SDK's local server, so this is
// the whole path a deployed render takes, without paying for one.
test('renders a library melody in the professional voice, to play and download', async ({
  page,
}) => {
  await page.goto('/');
  await pick(page, /Legato phrase/);
  await pick(page, /Professional model/);
  await page.getByRole('button', { name: 'Render' }).click();

  await expect(page.getByRole('main').getByRole('status')).toContainText('Rendered by fixture.', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expectAccessible(page);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download' }).click();
  const file = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of file) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe('fLaC');
});

test('renders the variant chosen with its own release', async ({ page }) => {
  await page.goto('/?melody=legato-phrase&source=professional');
  await pick(page, '90k steps');
  await page.getByRole('button', { name: 'Render' }).click();

  await expect(page.getByRole('main').getByRole('status')).toContainText(
    'Rendered by fixture-longer.',
    { timeout: 60_000 },
  );
  // No larger fixture is deployed, so that variant has nothing to render with.
  await pick(page, 'Larger');
  await expect(page.getByRole('radio', { name: /Professional model/ })).toHaveAccessibleDescription(
    'Not trained yet',
  );
});

test('serves the same render again from storage, once every job is forgotten', async ({
  request,
}) => {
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

  // Everything an API restart or redeploy loses, and more: the jobs and limits in Valkey.
  valkey('FLUSHALL');
  const again = await start();
  expect(again?.status).toBe('completed');
  const audio = await request.get(`/api/v1/renders/${again?.id ?? ''}/audio`);
  expect((await audio.body()).subarray(0, 4).toString()).toBe('fLaC');
});

test('plays a render already made without being asked, and marks its melody', async ({ page }) => {
  const status = page.getByRole('main').getByRole('status');
  await page.goto('/?melody=twinkle-twinkle&source=professional');
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(status).toContainText('Rendered by fixture.', { timeout: 60_000 });

  await page.reload();
  await expect(status).toContainText('Rendered by fixture.', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Render' })).toHaveCount(0);
  await expect(
    page.getByRole('radio', { name: /^Twinkle.*already rendered by the professional model$/ }),
  ).toBeVisible();
  await expectAccessible(page);

  // A melody nobody has rendered still waits to be asked.
  await pick(page, /B♭ major scale/);
  await expect(page.getByRole('button', { name: 'Render' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^B♭ major scale \(\d+ s\)$/ })).toBeVisible();
});
