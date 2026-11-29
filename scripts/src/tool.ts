/**
 * Run a pinned lint or security tool, identically on a laptop and in CI.
 *
 *   tool.ts <actionlint|hadolint|lychee|gitleaks|zizmor|checkov|trivy|opengrep>
 *   tool.ts image <tag>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { repoRoot, run } from './repo.ts';

const cache = path.join(repoRoot, '.cache/tools');

// Docker Hub images come through a mirror: runners share one address and hit its pull limit.
const images = {
  actionlint:
    'mirror.gcr.io/rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667',
  hadolint:
    'mirror.gcr.io/hadolint/hadolint:v2.15.1-debian@sha256:9a3944b7fddcb947d1ffd90829ac1a6e5c30479223358f249d8b96c7d0019e27',
  lychee:
    'mirror.gcr.io/lycheeverse/lychee:0.24.2@sha256:e2d19e57cf6ab037026f20b8e449a1f30d9d7f81eef4194763aab2eab20bd28d',
  gitleaks:
    'mirror.gcr.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f',
  zizmor:
    'ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516',
  checkov:
    'mirror.gcr.io/bridgecrew/checkov:3.4.11@sha256:68da9ede242807850ab346b533dc1e4d2b00e15a9e6b4b595654d39c7f2e2566',
  trivy:
    'mirror.gcr.io/aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb',
};

function inContainer(image: string, args: string[], options: string[] = []): void {
  run('docker', [
    'run',
    '--rm',
    '--volume',
    `${repoRoot}:/repo`,
    '--workdir',
    '/repo',
    ...options,
    image,
    ...args,
  ]);
}

const files = (...patterns: string[]): string[] =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...patterns], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);

const dockerfiles = () => files('*Dockerfile');

async function download(url: string, sha256: string, target: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${String(response.status)}): ${url}`);
  const body = Buffer.from(await response.arrayBuffer());
  const actual = createHash('sha256').update(body).digest('hex');
  if (actual !== sha256) throw new Error(`Checksum mismatch for ${url}: ${actual}`);
  await writeFile(target, body);
}

// Opengrep publishes no container image, so its release binary is fetched and verified.
const opengrep = {
  version: 'v2.1.0',
  rules: 'f1d2b562b414783763fd02a6ed2736eaed622efa',
  binaries: {
    'darwin-arm64': [
      'opengrep_osx_arm64',
      '0beb60121c3f1702c0aee34c0a7ca02599902f16676f54e4a95f317838f19bdd',
    ],
    'linux-x64': [
      'opengrep_linux_x86',
      'd6a68a84c01a3d8ee933f60847decf1b4d0fd7791a26833b32b95922baf28974',
    ],
  } as Record<string, [string, string]>,
};

async function runOpengrep(): Promise<void> {
  const platform = `${process.platform}-${process.arch}`;
  const binary = opengrep.binaries[platform];
  if (!binary) throw new Error(`No pinned Opengrep binary for ${platform}`);
  const [asset, sha256] = binary;
  await mkdir(cache, { recursive: true });

  const executable = path.join(cache, `${asset}-${opengrep.version}`);
  if (!existsSync(executable)) {
    const base = 'https://github.com/opengrep/opengrep/releases/download';
    await download(`${base}/${opengrep.version}/${asset}`, sha256, executable);
    await chmod(executable, 0o755);
  }

  const rules = path.join(cache, `opengrep-rules-${opengrep.rules}`);
  if (!existsSync(rules)) {
    run('git', ['init', '--quiet', rules]);
    run('git', [
      '-C',
      rules,
      'fetch',
      '--quiet',
      '--depth=1',
      'https://github.com/opengrep/opengrep-rules',
      opengrep.rules,
    ]);
    run('git', ['-C', rules, 'checkout', '--quiet', 'FETCH_HEAD']);
  }

  // Only the security rules; the rest of the ruleset is style and portability advice.
  const languages = ['dockerfile', 'javascript', 'python', 'terraform', 'typescript', 'yaml'];
  const configs = languages
    .flatMap((language) =>
      readdirSync(path.join(rules, language), { recursive: true, withFileTypes: true }),
    )
    .filter((entry) => entry.isDirectory() && entry.name === 'security')
    .map((entry) => path.join(entry.parentPath, entry.name));
  run(executable, [
    'scan',
    '--error',
    '--quiet',
    ...configs.flatMap((config) => ['--config', config]),
    '.',
  ]);
}

const trivyPolicy = [
  '--exit-code=1',
  '--severity=HIGH,CRITICAL',
  '--ignore-unfixed',
  '--cache-dir=.cache/trivy',
];

const healthUrls = new Map([
  ['api', 'http://127.0.0.1:3001/api/v1/health'],
  ['web', 'http://127.0.0.1:3000/'],
]);

/**
 * Start the image as locked down as the cluster runs it and wait for it to answer, so an image
 * missing a file or needing a writable disk fails here rather than after deployment.
 */
function startImage(tag: string): void {
  const app = path.basename(tag.split(':')[0] ?? '');
  const url = healthUrls.get(app);
  if (!url) throw new Error(`No health URL for ${tag}`);
  const docker = (...args: string[]) => spawnSync('docker', args, { encoding: 'utf8' });

  const started = docker(
    'run',
    '--detach',
    '--read-only',
    '--cap-drop=ALL',
    '--tmpfs=/tmp',
    '--tmpfs=/repo/apps/web/.next/cache',
    tag,
  );
  const container = started.stdout.trim();
  if (!container) throw new Error(`Could not start ${tag}: ${started.stderr}`);
  const probe = `fetch('${url}').then((r) => process.exit(r.ok ? 0 : 1))`;
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (docker('exec', container, 'node', '-e', probe).status === 0) return;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    }
    const logs = docker('logs', container);
    throw new Error(`${tag} never became healthy:\n${logs.stdout}${logs.stderr}`);
  } finally {
    docker('rm', '--force', container);
  }
}

/** Check and scan a locally built image; also the gate before anything is pushed. */
async function scanImage(tag: string): Promise<void> {
  if (!tag) throw new Error('Name the image to scan.');
  startImage(tag);
  await mkdir(cache, { recursive: true });
  const archive = `.cache/tools/${tag.replaceAll(/[^\w.-]/g, '_')}.tar`;
  run('docker', ['save', '--output', archive, tag]);
  inContainer(images.trivy, ['image', '--input', archive, ...trivyPolicy]);
}

async function runTrivy(): Promise<void> {
  for (const lockfile of files('*package-lock.json', '*uv.lock')) {
    inContainer(images.trivy, ['fs', '--scanners=vuln', ...trivyPolicy, lockfile]);
  }
  for (const dockerfile of dockerfiles()) {
    const tag = `trombone-synth/${path.basename(path.dirname(dockerfile))}:scan`;
    run('docker', ['build', '--load', '--file', dockerfile, '--tag', tag, '.']);
    await scanImage(tag);
  }
}

const tools = new Map<string, () => void | Promise<void>>(
  Object.entries({
    actionlint: () => {
      inContainer(images.actionlint, []);
    },
    hadolint: () => {
      inContainer(images.hadolint, ['hadolint', '--failure-threshold', 'info', ...dockerfiles()]);
    },
    lychee: () => {
      inContainer(images.lychee, [
        '--offline',
        '--include-fragments',
        '--no-progress',
        ...files('*.md'),
      ]);
    },
    // History, staged changes, then unstaged changes; ignored files never reach the repo.
    gitleaks: () => {
      const options = ['--redact', '--no-banner'];
      inContainer(images.gitleaks, ['git', ...options, '.']);
      inContainer(images.gitleaks, ['git', '--pre-commit', '--staged', ...options, '.']);
      inContainer(images.gitleaks, ['git', '--pre-commit', ...options, '.']);
    },
    zizmor: () => {
      inContainer(images.zizmor, ['--offline', '--persona=pedantic', '.github']);
    },
    checkov: () => {
      inContainer(images.checkov, ['--directory', '/repo', '--quiet', '--compact']);
    },
    trivy: runTrivy,
    image: () => scanImage(process.argv[3] ?? ''),
    opengrep: runOpengrep,
  }),
);

const name = process.argv[2] ?? '';
const tool = tools.get(name);
if (!tool) throw new Error(`Unknown tool "${name}". Use one of: ${[...tools.keys()].join(', ')}`);
await tool();
