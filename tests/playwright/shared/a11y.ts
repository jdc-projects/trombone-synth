import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Assert no automatically detectable WCAG 2.2 AA violations. */
export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  expect(violations).toEqual([]);
}
