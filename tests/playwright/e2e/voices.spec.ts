import { expect, test } from '@playwright/test';

import { expectAccessible } from '../shared/a11y.ts';

test('shows the voices served by the API through the proxy', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('listitem')).toHaveText([
    'Professional (open)',
    'Open',
    'Cup mute',
    'Harmon mute',
  ]);
  await expectAccessible(page);
});
