/**
 * Train on a Runpod pod: docs/specs/architecture/training.md.
 *
 *   train.ts <all|professional|mine> [--variant <variant>]... [--smoke] [--dev] [--no-wait]
 *
 * Each --variant is trained for each model, the default variant if none is given.
 * Locally it waits for the release and updates models.lock.json; GitHub Actions passes --no-wait
 * and the lockfile arrives as a pull request instead.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

import { modelsLockSchema, trainedVariantSchema } from '@trombone-synth/contracts';

import { loadEnv, required } from './env.ts';
import { github } from './github.ts';
import { repoRoot } from './repo.ts';
import { runpod } from './runpod.ts';
import { launch, Refusal, type Git, type Launcher, type Model } from './training/launch.ts';
import { deployable, lock } from './training/records.ts';

loadEnv();
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    variant: { type: 'string', multiple: true, default: ['default'] },
    smoke: { type: 'boolean', default: false },
    dev: { type: 'boolean', default: false },
    'no-wait': { type: 'boolean', default: false },
  },
});
const [target] = positionals;
if (positionals.length !== 1 || !['all', 'professional', 'mine'].includes(target ?? '')) {
  throw new Error(
    'Usage: train.ts <all|professional|mine> [--variant <variant>]... [--smoke] [--dev] [--no-wait]',
  );
}
const models: Model[] = target === 'all' ? ['professional', 'mine'] : [target as Model];
const variants = values.variant.map((variant) => trainedVariantSchema.parse(variant));

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
}

const repository =
  process.env.GITHUB_REPOSITORY ??
  git('remote', 'get-url', 'origin')
    .replace(/^.*github\.com[:/]/, '')
    .replace(/\.git$/, '');

const workingTree: Git = {
  changes: () => git('status', '--porcelain').split('\n').filter(Boolean),
  pushed: () => {
    // A workflow runs a commit GitHub already has, from a checkout without credentials to fetch.
    if (process.env.GITHUB_ACTIONS) return true;
    git('fetch', '--quiet', 'origin');
    return git('branch', '--remotes', '--contains', 'HEAD') !== '';
  },
  head: () => git('rev-parse', 'HEAD'),
  snapshot: () => {
    // A separate index, so the developer's staging area is left as it was; .gitignore still applies.
    const env = {
      ...process.env,
      GIT_INDEX_FILE: path.join(mkdtempSync(path.join(tmpdir(), 'train-')), 'index'),
    };
    const inTree = (...args: string[]) =>
      execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', env }).trim();
    inTree('read-tree', 'HEAD');
    inTree('add', '--all');
    const tree = inTree('write-tree');
    const commit = inTree('commit-tree', tree, '-p', 'HEAD', '-m', 'Training snapshot (--dev)');
    const branch = `train/dev-${commit.slice(0, 7)}`;
    git('push', '--quiet', 'origin', `${commit}:refs/heads/${branch}`);
    return { commit, branch };
  },
  discard: (branch) => {
    git('push', '--quiet', 'origin', '--delete', branch);
  },
};

const releaseToken = required('RELEASE_GITHUB_TOKEN');
const releases = github(repository, process.env.GITHUB_TOKEN ?? releaseToken);
const launcher: Launcher = {
  runpod: runpod(required('RUNPOD_TRAINING_API_KEY')),
  github: releases,
  releaseGitHub: github(repository, releaseToken),
  git: workingTree,
  tag: (model, variant, smoke) => {
    const args = [
      ...['run', '--locked', 'python', '-m', 'trombone_model.training', model],
      ...['--variant', variant, '--tag'],
    ];
    try {
      return execFileSync('uv', [...args, ...(smoke ? ['--smoke'] : [])], {
        cwd: path.join(repoRoot, 'apps/model'),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      }).trim();
    } catch {
      // The reason, such as a dataset that does not exist yet, is already on stderr.
      throw new Refusal(`could not work out the ${model} release tag`);
    }
  },
  bootstrap: readFileSync(path.join(repoRoot, 'apps/model/pod/bootstrap.sh'), 'utf8'),
  repository,
  releaseToken,
  trainingKey: required('RUNPOD_TRAINING_API_KEY'),
  now: () => Date.now(),
  sleep: (ms) => sleep(ms),
  log: (line) => {
    console.log(line);
  },
};

const lockfile = path.join(repoRoot, 'models.lock.json');
let failed = false;
for (const [model, variant] of models.flatMap((model) =>
  variants.map((variant) => [model, variant] as const),
)) {
  const named = `${model} ${variant}`;
  try {
    const outcome = await launch(launcher, {
      model,
      variant,
      smoke: values.smoke,
      dev: values.dev,
      wait: !values['no-wait'],
      trigger: process.env.GITHUB_ACTIONS ? 'actions' : 'local',
    });
    if (outcome.kind === 'failed') {
      console.error(`${named}: ${outcome.reason}`);
      failed = true;
      // No release records this run, so its cost is only reported here.
      console.error(`${named}: the pod billed about $${outcome.costUsd.toFixed(2)}`);
    } else if (outcome.kind === 'published' && deployable(outcome.release)) {
      const current = modelsLockSchema.parse(JSON.parse(readFileSync(lockfile, 'utf8')));
      writeFileSync(lockfile, `${JSON.stringify(lock(current, outcome.release), null, 2)}\n`);
      console.log(`Updated models.lock.json: ${named} is ${outcome.tag}`);
    }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(`${named}: ${error.message}`);
    failed = true;
  }
}
if (failed) process.exitCode = 1;
