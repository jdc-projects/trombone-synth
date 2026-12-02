/** What a published release changes in the repository: the lockfile and the two logs. */
import {
  MODEL_ASSETS,
  lockedModelSchema,
  parseReleaseTag,
  type LockedModel,
  type ModelsLock,
} from '@trombone-synth/contracts';

import type { Release } from '../github.ts';
import type { Model } from './launch.ts';

/** The fields of a release's `run.json` that the records use. */
export interface RunRecord {
  releaseTag: string;
  model: Model;
  smoke: boolean;
  complete: boolean;
  trigger: 'local' | 'actions';
  hardware: string;
  durationSeconds: number;
  costUsd: number | null;
  steps: number;
  result: string;
  metrics: Record<string, number | null>;
  settings: {
    seed: number;
    network: { layers: number; hidden: number };
    training: { batch: number; excerpt_seconds: number; learning_rate: number };
  };
}

/** Whether a release may be deployed: complete, full and not a `--dev` snapshot. */
export function deployable(release: Release): boolean {
  return !release.prerelease && lockedModelSchema.shape.tag.safeParse(release.tag_name).success;
}

function locked(release: Release): LockedModel {
  const digest = (name: string) => {
    const found = release.assets.find((asset) => asset.name === name)?.digest;
    if (!found) throw new Error(`${release.tag_name} has no digest for ${name}`);
    return found;
  };
  return lockedModelSchema.parse({
    tag: release.tag_name,
    assets: Object.fromEntries(MODEL_ASSETS.map((name) => [name, digest(name)])),
  });
}

/** The lockfile with the release in its model and variant's place, which its tag names. */
export function lock(current: ModelsLock, release: Release): ModelsLock {
  const named = parseReleaseTag(release.tag_name);
  if (!named) throw new Error(`${release.tag_name} is not a deployable release`);
  const { model, variant } = named;
  return {
    ...current,
    models: {
      ...current.models,
      [model]: { ...current.models[model], [variant]: locked(release) },
    },
  };
}

function date(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Appends a row to the experiment log's table. */
export function logExperiment(log: string, run: RunRecord, url: string, now: Date): string {
  const { batch, excerpt_seconds: excerpt, learning_rate: rate } = run.settings.training;
  const metrics = Object.entries(run.metrics)
    .map(([name, value]) => `${name} ${value === null ? 'n/a' : value.toPrecision(4)}`)
    .join(', ');
  const { layers, hidden } = run.settings.network;
  // The network and seed tell a run's variant apart from its default.
  const settings = [
    `${run.steps.toString()} steps`,
    `batch ${batch.toString()}`,
    `${excerpt.toString()} s excerpts`,
    `lr ${rate.toString()}`,
    `${layers.toString()} layers of ${hidden.toString()}`,
    `seed ${run.settings.seed.toString()}`,
  ].join(', ');
  const row = [
    date(now),
    `[${run.releaseTag}](${url})`,
    run.model,
    settings,
    run.hardware,
    `${(run.durationSeconds / 60).toFixed(1)} min`,
    run.costUsd === null ? 'unknown' : run.costUsd.toFixed(2),
    `${run.result}; ${metrics}`,
  ];
  return `${log.trimEnd()}\n| ${row.join(' | ')} |\n`;
}
