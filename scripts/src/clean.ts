/**
 * Remove the workspaces' build output, so source-only test suites run as they do on a fresh CI
 * checkout: a test that passes only against a stale build fails here too. Turborepo restores the
 * output from its cache when the build next runs.
 */
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

import { repoRoot } from './repo.ts';

for (const parent of ['apps', 'packages']) {
  const entries = await readdir(path.join(repoRoot, parent), { withFileTypes: true });
  for (const entry of entries.filter((item) => item.isDirectory())) {
    await rm(path.join(repoRoot, parent, entry.name, 'dist'), { recursive: true, force: true });
  }
}
