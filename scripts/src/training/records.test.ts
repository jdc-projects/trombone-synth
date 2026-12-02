import { describe, expect, it } from 'vitest';

import type { Release } from '../github.ts';
import { deployable, lock, logExperiment, type RunRecord } from './records.ts';

const TAG = 'model-professional-0123456789abcdef';
const digest = (char: string) => `sha256:${char.repeat(64)}`;

function release(overrides: Partial<Release> = {}): Release {
  return {
    tag_name: TAG,
    prerelease: false,
    draft: false,
    published_at: null,
    html_url: 'https://github.com/r',
    assets: [
      { name: 'model.safetensors', digest: digest('a'), url: 'u' },
      { name: 'manifest.json', digest: digest('b'), url: 'u' },
      { name: 'run.json', digest: digest('c'), url: 'u' },
    ],
    ...overrides,
  };
}

const RUN: RunRecord = {
  releaseTag: TAG,
  model: 'professional',
  smoke: false,
  complete: true,
  trigger: 'actions',
  hardware: 'NVIDIA GeForce RTX 4090',
  durationSeconds: 5400,
  costUsd: 1.04,
  steps: 30000,
  result: 'finished',
  metrics: { validationLoss: 3.21, pitchErrorCentsMedian: null },
  settings: {
    seed: 1,
    network: { layers: 4, hidden: 1024 },
    training: { batch: 16, excerpt_seconds: 1, learning_rate: 0.001 },
  },
};

describe('records', () => {
  it('deploys only complete full releases', () => {
    expect(deployable(release())).toBe(true);
    expect(deployable(release({ tag_name: `${TAG}-smoke`, prerelease: true }))).toBe(false);
    expect(deployable(release({ tag_name: `${TAG}-dev-1234567`, prerelease: true }))).toBe(false);
    expect(deployable(release({ tag_name: `${TAG}-partial-1`, prerelease: true }))).toBe(false);
  });

  it('locks a model’s variant to its release and asset digests, keeping the others', () => {
    const assets = {
      'model.safetensors': digest('a'),
      'manifest.json': digest('b'),
      'run.json': digest('c'),
    };
    const earlier = { tag: 'model-professional-larger-ffffffffffffffff', assets };
    const current = {
      version: 2 as const,
      models: { professional: { larger: earlier }, mine: {} },
    };

    expect(lock(current, release())).toEqual({
      version: 2,
      models: { professional: { larger: earlier, default: { tag: TAG, assets } }, mine: {} },
    });
    expect(
      lock(current, release({ tag_name: 'model-mine-longer-0123456789abcdef' })).models.mine,
    ).toEqual({ longer: { tag: 'model-mine-longer-0123456789abcdef', assets } });
  });

  it('refuses a release missing a digest, or one that is not deployable', () => {
    const current = { version: 2 as const, models: { professional: {}, mine: {} } };

    expect(() => lock(current, release({ assets: [] }))).toThrow(/no digest/);
    expect(() => lock(current, release({ tag_name: `${TAG}-smoke` }))).toThrow(
      /not a deployable release/,
    );
  });

  it('appends a run to the experiment log', () => {
    const log = '# Experiment log\n\n| Date | Run |\n| ---- | --- |\n';

    expect(logExperiment(log, RUN, 'https://github.com/r', new Date('2026-11-30T12:00:00Z'))).toBe(
      `${log}| 2026-11-30 | [${TAG}](https://github.com/r) | professional | 30000 steps, batch 16, 1 s excerpts, lr 0.001, 4 layers of 1024, seed 1 | NVIDIA GeForce RTX 4090 | 90.0 min | 1.04 | finished; validationLoss 3.210, pitchErrorCentsMedian n/a |\n`,
    );
  });
});
