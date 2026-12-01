import { expect, type Page } from '@playwright/test';

/**
 * Choose a radio option by clicking it as a person would. The app's radios are styled cards
 * whose real input is visually hidden, so the click goes to the card around it.
 */
export async function pick(page: Page, name: string | RegExp): Promise<void> {
  const radio = page.getByRole('radio', { name });
  await radio.locator('xpath=ancestor::label[1]').click();
  await expect(radio).toBeChecked();
}

/** Where the main player has got to, in seconds. */
export async function position(page: Page): Promise<number> {
  return Number(await page.getByRole('slider', { name: 'Position' }).inputValue());
}

/** Give a MIDI file to the upload, as choosing it in the browser's file picker would. */
export const upload = (page: Page, name: string, bytes: Uint8Array) =>
  page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'audio/midi',
    buffer: Buffer.from(bytes),
  });
