/**
 * Build, scan and push the app images, then hand their digests to OpenTofu.
 *
 *   IMAGE_REPOSITORY=ghcr.io/owner/repo RELEASE=<git sha> release.ts
 *
 * Expects a logged-in Docker client. Writes each app's image reference to $GITHUB_OUTPUT.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { repoRoot, run } from './repo.ts';

// The model image is the inference worker, with the deployed models baked in.
const apps = ['web', 'api', 'model'] as const;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

const repository = required('IMAGE_REPOSITORY').toLowerCase();
const release = required('RELEASE');
const output = required('GITHUB_OUTPUT');
const source = `https://github.com/${required('GITHUB_REPOSITORY')}`;

for (const app of apps) {
  const image = `${repository}/${app}`;
  const tag = `${image}:${release}`;
  run('docker', [
    'build',
    '--load',
    '--file',
    `apps/${app}/Dockerfile`,
    '--label',
    `org.opencontainers.image.source=${source}`,
    '--label',
    `org.opencontainers.image.revision=${release}`,
    '--tag',
    tag,
    '.',
  ]);
  run('node', ['scripts/src/tool.ts', 'image', tag]);
  run('docker', ['push', tag]);

  // Deploy what was scanned, by digest, so a moved tag cannot change what runs.
  const digests = execFileSync('docker', ['inspect', '--format', '{{json .RepoDigests}}', tag], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const reference = (JSON.parse(digests) as string[]).find((ref) => ref.startsWith(`${image}@`));
  if (!reference) throw new Error(`No pushed digest for ${tag}`);
  appendFileSync(output, `${app}=${reference}\n`);

  // A CI runner's Docker storage is capped (10Gi) and the worker alone takes about half, so each
  // pushed image and its build cache go before the next is built.
  run('docker', ['image', 'rm', tag]);
  if (process.env['CI']) run('docker', ['builder', 'prune', '--force']);
}
