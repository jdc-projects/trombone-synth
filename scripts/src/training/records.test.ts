import { describe, expect, it } from 'vitest';

import type { Release } from '../github.ts';
import { deployable, lock, logCost, logExperiment, type RunRecord } from './records.ts';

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
  settings: { training: { batch: 16, excerpt_seconds: 1, learning_rate: 0.001 } },
};

describe('records', () => {
  it('deploys only complete full releases', () => {
    expect(deployable(release())).toBe(true);
    expect(deployable(release({ tag_name: `${TAG}-smoke`, prerelease: true }))).toBe(false);
    expect(deployable(release({ tag_name: `${TAG}-dev-1234567`, prerelease: true }))).toBe(false);
    expect(deployable(release({ tag_name: `${TAG}-partial-1`, prerelease: true }))).toBe(false);
  });

  it('locks a model to its release and asset digests', () => {
    const current = { version: 1 as const, models: { professional: null, mine: null } };

    expect(lock(current, 'professional', release())).toEqual({
      version: 1,
      models: {
        professional: {
          tag: TAG,
          assets: {
            'model.safetensors': digest('a'),
            'manifest.json': digest('b'),
            'run.json': digest('c'),
          },
        },
        mine: null,
      },
    });
  });

  it('refuses a release missing a digest', () => {
    const current = { version: 1 as const, models: { professional: null, mine: null } };

    expect(() => lock(current, 'professional', release({ assets: [] }))).toThrow(/no digest/);
  });

  it('appends a run to the experiment log', () => {
    const log = '# Experiment log\n\n| Date | Run |\n| ---- | --- |\n';

    expect(logExperiment(log, RUN, 'https://github.com/r', new Date('2026-11-30T12:00:00Z'))).toBe(
      `${log}| 2026-11-30 | [${TAG}](https://github.com/r) | professional | 30000 steps, batch 16, 1 s excerpts, lr 0.001 | NVIDIA GeForce RTX 4090 | 90.0 min | 1.04 | finished; validationLoss 3.210, pitchErrorCentsMedian n/a |\n`,
    );
  });

  it('appends a cost and restates the total', () => {
    const log = [
      '# Cost log',
      '',
      '| Date       | Step | Cost (USD) | Balance after |',
      '| ---------- | ---- | ---------- | ------------- |',
      '| 2026-11-29 | Scaffolding | 0.00 | not yet checked |',
      '| 2026-11-30 | Smoke | 0.05 | 199.95 |',
      '',
      '**Total spent: $0.05**',
      '',
    ].join('\n');
    const updated = logCost(log, 'Training', 1.04, 198.91, new Date('2026-11-30T12:00:00Z'));

    expect(updated).toContain(
      '| 2026-11-30 | Smoke | 0.05 | 199.95 |\n| 2026-11-30 | Training | 1.04 | 198.91 |',
    );
    expect(updated.trimEnd().endsWith('**Total spent: $1.09**')).toBe(true);
  });
});
