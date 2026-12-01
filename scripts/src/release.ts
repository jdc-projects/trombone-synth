/**
 * Build, scan and push the app images whose inputs changed, then hand every app's digest to
 * OpenTofu.
 *
 *   IMAGE_REPOSITORY=ghcr.io/owner/repo RELEASE=<git sha> release.ts
 *
 * Each pushed image is also tagged `inputs-<hash>` with a digest of what it was built from
 * (image-inputs.ts). When that tag already exists, the image it names is deployed again, tagged
 * with this release, instead of being rebuilt: it was started and scanned when first pushed.
 * Every build reuses the unchanged layers of the last image pushed (image-build.ts).
 *
 * Expects a logged-in Docker client. Writes each app's image reference to $GITHUB_OUTPUT.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { buildArgs, cacheImage } from './image-build.ts';
import { inputsHash } from './image-inputs.ts';
import { repoRoot, run } from './repo.ts';

// The model image is the inference worker, with the deployed models baked in.
const apps = ['web', 'api', 'model'] as const;
type App = (typeof apps)[number];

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

/** Run a command from the repo root, inheriting output, and resolve with whether it succeeded. */
function succeeds(command: string, args: string[]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repoRoot, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (status) => {
      resolve(status === 0);
    });
  });
}

// A CI runner's Docker storage is capped and the worker alone takes about half, so build cache
// goes whenever an image is done with.
const prune = () => {
  if (process.env['CI']) run('docker', ['builder', 'prune', '--force']);
};

/** Build the app's image, reusing the last pushed image's layers if they can be had. */
async function build(app: App, tags: string[]): Promise<void> {
  const image = {
    dockerfile: `apps/${app}/Dockerfile`,
    tags,
    labels: {
      'org.opencontainers.image.source': source,
      'org.opencontainers.image.revision': release,
    },
  };
  if (await succeeds('docker', buildArgs({ ...image, cacheFrom: cacheImage(repository, app) }))) {
    return;
  }
  // The cache is a speed-up, never a reason not to deploy: build once more from nothing.
  console.error(`${app}: the build reusing ${cacheImage(repository, app)} failed; building afresh`);
  prune();
  if (!(await succeeds('docker', buildArgs(image)))) throw new Error(`${app}: the build failed`);
}

/** Start and scan the built image, push it under every tag, and return its digest. */
function scanAndPush(tags: string[]): string {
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

  run('docker', ['image', 'rm', ...tags]);
  return digest;
}

interface Plan {
  app: App;
  image: string;
  /** This release's tag, then the inputs tag, then the tag the next build reuses. */
  tags: string[];
}

const deploy = (app: App, image: string, digest: string) => {
  // Deploy by digest, so a moved tag cannot change what runs.
  appendFileSync(output, `${app}=${image}@${digest}\n`);
};

const toBuild: Plan[] = [];
for (const app of apps) {
  const image = `${repository}/${app}`;
  const hash = inputsHash(app, (paths) => git(['ls-tree', '-r', 'HEAD', '--', ...paths]));
  const built = `${image}:inputs-${hash}`;
  const tag = `${image}:${release}`;

  const digest = pushedDigest(built);
  if (digest) {
    console.log(`${app}: inputs unchanged, reusing ${built} (${digest})`);
    run('docker', ['buildx', 'imagetools', 'create', '--tag', tag, `${image}@${digest}`]);
    deploy(app, image, digest);
  } else {
    toBuild.push({ app, image, tags: [tag, built, cacheImage(repository, app)] });
  }
}

// The web and API images are small, so they build side by side; their pushes are small too. The
// worker builds alone once they are pushed and gone, as it needs most of the runner's storage.
const [small, large] = [
  toBuild.filter(({ app }) => app !== 'model'),
  toBuild.filter(({ app }) => app === 'model'),
];
await Promise.all(small.map(({ app, tags }) => build(app, tags)));
for (const { app, image, tags } of small) deploy(app, image, scanAndPush(tags));
prune();
for (const { app, image, tags } of large) {
  await build(app, tags);
  deploy(app, image, scanAndPush(tags));
  prune();
}
