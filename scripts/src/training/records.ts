/** What a published release changes in the repository: the lockfile and the two logs. */
import {
  MODEL_ASSETS,
  lockedModelSchema,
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
  settings: { training: { batch: number; excerpt_seconds: number; learning_rate: number } };
}

/** Whether a release may be deployed: complete, full and not a `--dev` snapshot. */
export function deployable(release: Release): boolean {
  return !release.prerelease && lockedModelSchema.shape.tag.safeParse(release.tag_name).success;
}

export function locked(release: Release): LockedModel {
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

export function lock(current: ModelsLock, model: Model, release: Release): ModelsLock {
  return { ...current, models: { ...current.models, [model]: locked(release) } };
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
  const settings = `${run.steps.toString()} steps, batch ${batch.toString()}, ${excerpt.toString()} s excerpts, lr ${rate.toString()}`;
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

/** Appends a row to the cost log's table and restates the total from every row. */
export function logCost(
  log: string,
  step: string,
  usd: number,
  balance: number,
  now: Date,
): string {
  const lines = log.trimEnd().split('\n');
  const totalAt = lines.findIndex((line) => line.startsWith('**Total spent'));
  const table = lines
    .slice(0, totalAt === -1 ? lines.length : totalAt)
    .join('\n')
    .trimEnd();
  const row = `| ${date(now)} | ${step} | ${usd.toFixed(2)} | ${balance.toFixed(2)} |`;
  const rows = [...table.split('\n'), row].filter((line) => /^\| \d{4}-/.test(line));
  const spent = rows.reduce((sum, line) => sum + Number(line.split('|')[3]?.trim() ?? 0), 0);
  return `${table}\n${row}\n\n**Total spent: $${spent.toFixed(2)}**\n`;
}
