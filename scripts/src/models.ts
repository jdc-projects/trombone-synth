/**
 * Fetch the deployed models into apps/model/models/<model>/, and each other variant into
 * <model>-<variant>/, as models.lock.json names them, for the worker image and the API's manifests.
 *
 *   models.ts [--fixture] [--all] [--out <folder>]
 *
 * Each asset must match the digest the lockfile records. A variant the lockfile leaves out is not
 * deployed, and the app does not offer it. The second seed is fetched only with --all, for the
 * evaluation; the app never serves it. With --fixture, untrained stand-ins are written instead of
 * fetching anything, for local runs and CI.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { MODEL_ASSETS, modelsLockSchema, variantIdSchema } from '@trombone-synth/contracts';

import { loadEnv } from './env.ts';
import { github } from './github.ts';
import { repoRoot, run } from './repo.ts';

loadEnv();
const { values } = parseArgs({
  options: {
    fixture: { type: 'boolean', default: false },
    all: { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});
const folder = path.resolve(values.out ?? path.join(repoRoot, 'apps/model/models'));

// What was there belongs to an earlier lockfile; only the .gitkeep is committed.
mkdirSync(folder, { recursive: true });
for (const entry of readdirSync(folder, { withFileTypes: true })) {
  if (entry.isDirectory() && /^(professional|mine)(-|$)/.test(entry.name)) {
    rmSync(path.join(folder, entry.name), { recursive: true, force: true });
  }
}

if (values.fixture) {
  run('uv', [
    'run',
    '--locked',
    '--directory',
    'apps/model',
    'python',
    '-m',
    'trombone_model.serving.fixture',
    folder,
  ]);
} else {
  const lock = modelsLockSchema.parse(
    JSON.parse(readFileSync(path.join(repoRoot, 'models.lock.json'), 'utf8')),
  );
  const releases = github(
    process.env.GITHUB_REPOSITORY ?? 'jdc-projects/trombone-synth',
    // The repository is public, so a clone with no tokens can fetch the models too.
    process.env.GITHUB_TOKEN ?? process.env.RELEASE_GITHUB_TOKEN,
  );
  const served = new Set<string>(variantIdSchema.options);
  for (const [model, variants] of Object.entries(lock.models)) {
    // The default is the model; its other variants are offered beside it, never instead.
    if (!variants.default) {
      console.log(`${model}: not trained yet, so its voices are disabled`);
      continue;
    }
    for (const [variant, locked] of Object.entries(variants)) {
      if (!values.all && !served.has(variant)) continue;
      const release = await releases.release(locked.tag);
      if (!release) throw new Error(`${locked.tag} is in the lockfile but not published`);
      const into = path.join(folder, variant === 'default' ? model : `${model}-${variant}`);
      mkdirSync(into, { recursive: true });
      for (const name of MODEL_ASSETS) {
        const asset = release.assets.find((candidate) => candidate.name === name);
        if (!asset) throw new Error(`${locked.tag} has no ${name}`);
        const bytes = await releases.asset(asset);
        const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
        if (digest !== locked.assets[name]) {
          throw new Error(
            `${locked.tag} ${name} is ${digest}, but the lockfile says ${locked.assets[name]}`,
          );
        }
        writeFileSync(path.join(into, name), bytes);
      }
      console.log(`${model} ${variant}: ${locked.tag}`);
    }
  }
}
