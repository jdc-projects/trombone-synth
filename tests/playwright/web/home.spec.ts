import { expect, test } from '@playwright/test';
import { VOICES } from '@trombone-synth/contracts';

import { expectAccessible } from '../shared/a11y.ts';

test('lists the voices it is given', async ({ page }) => {
  await page.route('**/api/v1/voices', (route) => route.fulfill({ json: { voices: VOICES } }));
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trombone Synth');
  await expect(page.getByRole('listitem')).toHaveCount(VOICES.length);
  await expectAccessible(page);
});

test('explains a failed request accessibly', async ({ page }) => {
  await page.route('**/api/v1/voices', (route) => route.fulfill({ status: 500 }));
  await page.goto('/');

  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await expectAccessible(page);
});
