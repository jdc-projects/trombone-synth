import { expect, test, type Page } from '@playwright/test';
import type { ListeningResults, Pair } from '@trombone-synth/contracts';

import { expectAccessible } from '../shared/a11y.ts';

const ROUND = 'a'.repeat(32);

/** A quarter of a second of A4, as a 16-bit mono WAV, for a clip to play. */
function wav(): Buffer {
  const rate = 8000;
  const samples = Array.from({ length: rate / 4 }, (_, i) =>
    Math.round(0.3 * 0x7fff * Math.sin((2 * Math.PI * 440 * i) / rate)),
  );
  const bytes = Buffer.alloc(44 + 2 * samples.length);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + 2 * samples.length, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(2 * samples.length, 40);
  samples.forEach((sample, i) => bytes.writeInt16LE(sample, 44 + 2 * i));
  return bytes;
}

/** The listening API: pairs in turn, votes revealing the sampled trombone and my model. */
async function serveTest(page: Page) {
  const votes: unknown[] = [];
  let pairs = 0;
  await page.route('**/api/v1/listening/pairs', async (route) => {
    pairs += 1;
    const id = String(pairs).padStart(32, '0');
    const pair: Pair = {
      round: ROUND,
      id,
      a: `/api/v1/listening/clips/${'1'.repeat(23)}${String(pairs)}`,
      b: `/api/v1/listening/clips/${'2'.repeat(23)}${String(pairs)}`,
      seconds: 0.25,
    };
    await route.fulfill({ status: 201, json: pair });
  });
  await page.route('**/api/v1/listening/clips/*', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: wav() }),
  );
  await page.route('**/api/v1/listening/votes', async (route) => {
    votes.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      json: { a: { source: 'sampled', variant: null }, b: { source: 'mine', variant: 'larger' } },
    });
  });
  return votes;
}

const play = (page: Page, clip: string) =>
  page.getByLabel(clip).evaluate((audio: HTMLAudioElement) => audio.play());

test('plays a pair of a round, takes the vote and reveals what made each clip', async ({
  page,
}) => {
  const votes = await serveTest(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Blind test' }).click();
  await expect(
    page.getByRole('heading', { name: 'Which sounds more like a real trombone?', level: 1 }),
  ).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Start a round' }).click();
  const pickB = page.getByRole('button', { name: 'B sounds more real' });
  await expect(pickB).toBeDisabled();
  await expectAccessible(page);

  await play(page, 'Clip A');
  await play(page, 'Clip B');
  // Playing one clip pauses the other.
  await expect
    .poll(() => page.getByLabel('Clip A').evaluate((a: HTMLAudioElement) => a.paused))
    .toBe(true);
  await pickB.click();

  await expect(page.getByRole('heading', { name: 'You picked B' })).toBeVisible();
  await expect(page.getByText('A was the sampled trombone.')).toBeVisible();
  await expect(page.getByText('B was my model (larger).')).toBeVisible();
  expect(votes).toEqual([{ pair: '1'.padStart(32, '0'), pick: 'b' }]);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Next pair' }).click();
  await expect(page.getByRole('status')).toHaveText('Pair 2 of 10');
});

test('says when the test is not ready', async ({ page }) => {
  await page.route('**/api/v1/listening/pairs', (route) =>
    route.fulfill({
      status: 503,
      json: { statusCode: 503, message: 'The listening test is not ready yet.' },
    }),
  );
  await page.goto('/blind-test');

  await page.getByRole('button', { name: 'Start a round' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'The listening test is not ready yet.',
  );
});

test('shows the results without a clip, a player or a clip id', async ({ page }) => {
  const results: ListeningResults = {
    votes: 40,
    standings: [
      {
        source: 'professional',
        variant: 'default',
        release: 'model-professional-3',
        strength: 0.8,
        low: 0.1,
        high: 1.5,
        votes: 40,
        overSampled: { picked: 14, of: 20 },
      },
      {
        source: 'sampled',
        variant: null,
        release: null,
        strength: 0,
        low: 0,
        high: 0,
        votes: 40,
        overSampled: null,
      },
    ],
  };
  await page.route('**/api/v1/listening/results', (route) =>
    route.fulfill({ status: 200, json: results }),
  );
  await page.goto('/blind-test/results');

  const table = page.getByRole('table', { name: '40 votes so far, strongest first.' });
  await expect(table.getByRole('row', { name: /The professional model/ })).toContainText('69 %');
  await expect(page.locator('audio')).toHaveCount(0);
  expect(await page.content()).not.toContain('/clips/');
  await expectAccessible(page);
});
