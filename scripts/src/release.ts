/**
 * Build, scan and push the app images whose inputs changed, then hand every app's digest to
 * OpenTofu.
 *
 *   IMAGE_REPOSITORY=ghcr.io/owner/repo RELEASE=<git sha> release.ts
 *
 * Each pushed image is also tagged `inputs-<hash>` with a digest of what it was built from
 * (image-inputs.ts). When that tag already exists, the image it names is deployed again, tagged
 * with this release, instead of being rebuilt: it was started and scanned when first pushed.
 *
 * Expects a logged-in Docker client. Writes each app's image reference to $GITHUB_OUTPUT.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { inputsHash } from './image-inputs.ts';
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

const git = (args: string[]) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' });

/** The digest a tag names in the registry, or undefined if it is not there. */
function pushedDigest(reference: string): string | undefined {
  const { status, stdout } = spawnSync(
    'docker',
    ['buildx', 'imagetools', 'inspect', '--format', '{{json .Manifest}}', reference],
    { cwd: repoRoot, encoding: 'utf8' },
  );
  if (status !== 0) return undefined;
  return (JSON.parse(stdout) as { digest?: string }).digest;
}

/** Build, start and scan the app's image, push it under both tags, and return its digest. */
function buildAndPush(app: string, tags: string[]): string {
  run('docker', [
    'build',
    '--load',
    '--file',
    `apps/${app}/Dockerfile`,
    '--label',
    `org.opencontainers.image.source=${source}`,
    '--label',
    `org.opencontainers.image.revision=${release}`,
    ...tags.flatMap((tag) => ['--tag', tag]),
    '.',
  ]);
  const [tag = ''] = tags;
  run('node', ['scripts/src/tool.ts', 'image', tag]);
  for (const each of tags) run('docker', ['push', each]);

  const digests = execFileSync('docker', ['inspect', '--format', '{{json .RepoDigests}}', tag], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const image = tag.slice(0, tag.lastIndexOf(':'));
  const digest = (JSON.parse(digests) as string[])
    .find((ref) => ref.startsWith(`${image}@`))
    ?.slice(image.length + 1);
  if (!digest) throw new Error(`No pushed digest for ${tag}`);

  // A CI runner's Docker storage is capped and the worker alone takes about half, so each pushed
  // image and its build cache go before the next is built.
  run('docker', ['image', 'rm', ...tags]);
  if (process.env['CI']) run('docker', ['builder', 'prune', '--force']);
  return digest;
}

for (const app of apps) {
  const image = `${repository}/${app}`;
  const hash = inputsHash(app, (paths) => git(['ls-tree', '-r', 'HEAD', '--', ...paths]));
  const built = `${image}:inputs-${hash}`;
  const tag = `${image}:${release}`;

  let digest = pushedDigest(built);
  if (digest) {
    console.log(`${app}: inputs unchanged, reusing ${built} (${digest})`);
    run('docker', ['buildx', 'imagetools', 'create', '--tag', tag, `${image}@${digest}`]);
  } else {
    digest = buildAndPush(app, [tag, built]);
  }
  // Deploy by digest, so a moved tag cannot change what runs.
  appendFileSync(output, `${app}=${image}@${digest}\n`);
}
