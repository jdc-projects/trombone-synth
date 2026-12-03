// @vitest-environment node
import { readFile } from 'node:fs/promises';

import { modelsLockSchema } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import evaluation from './evaluation.json';

const root = new URL('../../../../', import.meta.url);
const read = async (file: string) => readFile(new URL(file, root), 'utf8');

/**
 * The published results describe the models released: every variant of each. When the lockfile moves to new
 * models, these fail until `npm run evaluate` is run again and the commentary beside the tables,
 * in the README and on the "How it works" page, is checked against the new numbers.
 */
describe('the published evaluation', () => {
  it('is of every released model, in every variant', async () => {
    const lock = modelsLockSchema.parse(JSON.parse(await read('models.lock.json')));
    const released = Object.fromEntries(
      Object.entries(lock.models).map(([model, variants]) => [
        model,
        Object.fromEntries(
          Object.entries(variants).map(([variant, locked]) => [variant, locked.tag]),
        ),
      ]),
    );
    const tags = (runs: Record<string, Record<string, { tag: string }>>) =>
      Object.fromEntries(
        Object.entries(runs).map(([model, variants]) => [
          model,
          Object.fromEntries(Object.entries(variants).map(([variant, run]) => [variant, run.tag])),
        ]),
      );

    expect(evaluation.models).toEqual(released);
    expect(tags(evaluation.training)).toEqual(released);
    expect(
      Object.fromEntries(
        Object.entries(evaluation.variants).map(([model, rows]) => [
          model,
          Object.fromEntries(rows.map((row) => [row.variant, row.tag])),
        ]),
      ),
    ).toEqual(released);
  });

  it('is what the README shows', async () => {
    const readme = await read('README.md');

    for (const variants of Object.values(evaluation.models)) {
      for (const tag of Object.values(variants)) expect(readme).toContain(`\`${tag}\``);
    }
  });
});
