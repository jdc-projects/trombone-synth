import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { modelsLockSchema, parseReleaseTag } from './models-lock.ts';

const digest = `sha256:${'a'.repeat(64)}`;
const assets = { 'model.safetensors': digest, 'manifest.json': digest, 'run.json': digest };
const locked = { tag: 'model-professional-0123456789abcdef', assets };
const lockfile = (professional: Record<string, unknown>) => ({
  version: 2,
  models: { professional, mine: {} },
});

describe('modelsLockSchema', () => {
  it('accepts the committed lockfile', () => {
    const file = readFileSync(new URL('../../../models.lock.json', import.meta.url), 'utf8');

    expect(modelsLockSchema.safeParse(JSON.parse(file)).success).toBe(true);
  });

  it('accepts trained variants, and a model with none', () => {
    expect(
      modelsLockSchema.parse(
        lockfile({
          default: locked,
          'larger-longer': { tag: 'model-professional-larger-longer-0123456789abcdef', assets },
          'second-seed': { tag: 'model-professional-second-seed-0123456789abcdef', assets },
        }),
      ),
    ).toBeTruthy();
  });

  it.each([
    ['a smoke release', { default: { ...locked, tag: `${locked.tag}-smoke` } }],
    ['a partial release', { default: { ...locked, tag: `${locked.tag}-partial-1764470000` } }],
    ['a missing asset', { default: { ...locked, assets: { 'model.safetensors': digest } } }],
    ['an unknown variant', { huge: locked }],
    ['another variant’s release', { larger: locked }],
    ['another model’s release', { default: { ...locked, tag: 'model-mine-0123456789abcdef' } }],
  ])('refuses %s', (_, professional) => {
    expect(modelsLockSchema.safeParse(lockfile(professional)).success).toBe(false);
  });

  it('refuses the version before variants', () => {
    expect(
      modelsLockSchema.safeParse({ version: 1, models: { professional: locked, mine: null } })
        .success,
    ).toBe(false);
  });
});

describe('parseReleaseTag', () => {
  it.each([
    ['model-mine-0123456789abcdef', { model: 'mine', variant: 'default' }],
    ['model-mine-larger-0123456789abcdef', { model: 'mine', variant: 'larger' }],
    ['model-mine-larger-longer-0123456789abcdef', { model: 'mine', variant: 'larger-longer' }],
    ['model-professional-longer-0123456789abcdef', { model: 'professional', variant: 'longer' }],
    ['model-mine-0123456789abcdef-smoke', undefined],
    ['model-mine-huge-0123456789abcdef', undefined],
    ['model-mine-default-0123456789abcdef', undefined],
  ])('reads %s', (tag, expected) => {
    expect(parseReleaseTag(tag)).toEqual(expected);
  });
});
