/**
 * Record a published model release in the repository, for the release workflow: append the run
 * to the experiment log and, for a deployable run started from GitHub Actions, point
 * models.lock.json at it. The workflow raises the pull request.
 *
 *   RELEASE_TAG=<tag> GITHUB_REPOSITORY=<owner/name> GITHUB_TOKEN=… model-release.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { modelsLockSchema } from '@trombone-synth/contracts';

import { loadEnv, required } from './env.ts';
import { github } from './github.ts';
import { repoRoot } from './repo.ts';
import { deployable, lock, logExperiment, type RunRecord } from './training/records.ts';

loadEnv();
const tag = required('RELEASE_TAG');
const releases = github(required('GITHUB_REPOSITORY'), required('GITHUB_TOKEN'));
const release = await releases.release(tag);
const asset = release?.assets.find((candidate) => candidate.name === 'run.json');
if (!release || !asset) throw new Error(`${tag} has no run.json`);
const run = JSON.parse((await releases.asset(asset)).toString('utf8')) as RunRecord;
const now = new Date();

function update(file: string, change: (text: string) => string): void {
  const full = path.join(repoRoot, file);
  writeFileSync(full, change(readFileSync(full, 'utf8')));
}

update('docs/logs/experiment-log.md', (log) => logExperiment(log, run, release.html_url, now));
// A local run's launcher has already updated its own lockfile.
if (run.trigger === 'actions' && deployable(release)) {
  update('models.lock.json', (text) => {
    const current = modelsLockSchema.parse(JSON.parse(text));
    return `${JSON.stringify(lock(current, run.model, release), null, 2)}\n`;
  });
}
console.log(`Recorded ${tag}`);
