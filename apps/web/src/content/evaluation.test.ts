// @vitest-environment node
import { readFile } from 'node:fs/promises';

import { modelsLockSchema } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import evaluation from './evaluation.json';

const root = new URL('../../../../', import.meta.url);
const read = async (file: string) => readFile(new URL(file, root), 'utf8');

/**
 * The published results describe the models the app serves. When the lockfile moves to new
 * models, these fail until `npm run evaluate` is run again and the commentary beside the tables,
 * in the README and on the "How it works" page, is checked against the new numbers.
 */
describe('the published evaluation', () => {
  it('is of the deployed models', async () => {
    const lock = modelsLockSchema.parse(JSON.parse(await read('models.lock.json')));
    const deployed = Object.fromEntries(
      Object.entries(lock.models).map(([model, variants]) => [model, variants.default?.tag]),
    );

    expect(evaluation.models).toEqual(deployed);
    expect(
      Object.fromEntries(
        Object.entries(evaluation.training).map(([model, run]) => [model, run.tag]),
      ),
    ).toEqual(deployed);
  });

  it('is what the README shows', async () => {
    const readme = await read('README.md');

    for (const tag of Object.values(evaluation.models)) expect(readme).toContain(`\`${tag}\``);
  });
});
