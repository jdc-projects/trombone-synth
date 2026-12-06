/**
 * Start a built image as locked down as the cluster runs it and wait for it to answer, so an image
 * missing a file or needing a writable disk fails here rather than after deployment.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

interface Start {
  /** Run inside the container; succeeds once the app answers. */
  probe: string[];
  /** In place of the image's own command. */
  command?: string[];
}

/** A probe that each URL answers OK. */
const node = (...urls: string[]) => [
  'node',
  '-e',
  `Promise.all(${JSON.stringify(urls)}.map((url) => fetch(url))).then((rs) => process.exit(rs.every((r) => r.ok) ? 0 : 1))`,
];
const python = '/repo/apps/model/.venv/bin/python';
const starts = new Map<string, Start>([
  ['api', { probe: node('http://127.0.0.1:3001/api/v1/health') }],
  // The page, and the path Kubernetes probes.
  ['web', { probe: node('http://127.0.0.1:3000/', 'http://127.0.0.1:3000/health') }],
  // The worker answers Runpod's queue, not HTTP, so it is started on the SDK's local server with
  // its baked-in models instead, which proves the same imports and model loading.
  [
    'model',
    {
      command: [python, '-m', 'trombone_model.serving.local'],
      probe: [
        python,
        '-c',
        "import httpx; httpx.get('http://127.0.0.1:3002/docs', follow_redirects=True).raise_for_status()",
      ],
    },
  ],
]);

/** How to start and probe an app's image; the app is the last part of the image repository. */
export function startFor(tag: string): Start {
  const start = starts.get(path.basename(tag.split(':')[0] ?? ''));
  if (!start) throw new Error(`No health check for ${tag}`);
  return start;
}

export async function waitUntil(
  ready: () => boolean,
  attempts: number,
  delayMs: number,
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (ready()) return true;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

const docker = (...args: string[]) => spawnSync('docker', args, { encoding: 'utf8' });

function startLockedDown(tag: string, command: string[] = []): string {
  const { stdout, stderr } = docker(
    'run',
    '--detach',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--user=1000:1000',
    // Sentry starts as it does when deployed; nothing listens at this address.
    '--env=SENTRY_DSN=http://key@127.0.0.1:9/1',
    // The probe only starts the worker: one thread keeps PyTorch's MKL off the multithreaded path
    // that dies with an illegal instruction on CPUs without AVX2, like the homelab runners'.
    '--env=OMP_NUM_THREADS=1',
    '--tmpfs=/tmp',
    '--tmpfs=/repo/apps/web/.next/cache',
    tag,
    ...command,
  );
  if (!stdout.trim()) throw new Error(`Could not start ${tag}: ${stderr}`);
  return stdout.trim();
}

export async function startImage(tag: string): Promise<void> {
  const { probe, command } = startFor(tag);
  const container = startLockedDown(tag, command);
  try {
    const answers = () => docker('exec', container, ...probe).status === 0;
    if (!(await waitUntil(answers, 60, 1000))) {
      const { stdout, stderr } = docker('logs', container);
      throw new Error(`${tag} never became healthy:\n${stdout}${stderr}`);
    }
  } finally {
    docker('rm', '--force', container);
  }
}
