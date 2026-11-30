import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { modelsLockSchema } from './models-lock.ts';

const digest = `sha256:${'a'.repeat(64)}`;
const locked = {
  tag: 'model-professional-0123456789abcdef',
  assets: { 'model.safetensors': digest, 'manifest.json': digest, 'run.json': digest },
};

describe('modelsLockSchema', () => {
  it('accepts the committed lockfile', () => {
    const file = readFileSync(new URL('../../../models.lock.json', import.meta.url), 'utf8');

    expect(modelsLockSchema.safeParse(JSON.parse(file)).success).toBe(true);
  });

  it('accepts a trained model', () => {
    expect(
      modelsLockSchema.parse({ version: 1, models: { professional: locked, mine: null } }),
    ).toBeTruthy();
  });

  it.each([
    ['a smoke release', { ...locked, tag: `${locked.tag}-smoke` }],
    ['a partial release', { ...locked, tag: `${locked.tag}-partial-1764470000` }],
    ['a missing asset', { ...locked, assets: { 'model.safetensors': digest } }],
  ])('refuses %s', (_, model) => {
    expect(
      modelsLockSchema.safeParse({ version: 1, models: { professional: model, mine: null } })
        .success,
    ).toBe(false);
  });
});
