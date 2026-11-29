/**
 * Start a built image as locked down as the cluster runs it and wait for it to answer, so an image
 * missing a file or needing a writable disk fails here rather than after deployment.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const healthUrls = new Map([
  ['api', 'http://127.0.0.1:3001/api/v1/health'],
  ['web', 'http://127.0.0.1:3000/'],
]);

/** The app is named by the last part of the image repository. */
export function healthUrl(tag: string): string {
  const url = healthUrls.get(path.basename(tag.split(':')[0] ?? ''));
  if (!url) throw new Error(`No health URL for ${tag}`);
  return url;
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

function startLockedDown(tag: string): string {
  const { stdout, stderr } = docker(
    'run',
    '--detach',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--user=1000:1000',
    // Sentry starts as it does when deployed; nothing listens at this address.
    '--env=SENTRY_DSN=http://key@127.0.0.1:9/1',
    '--tmpfs=/tmp',
    '--tmpfs=/repo/apps/web/.next/cache',
    tag,
  );
  if (!stdout.trim()) throw new Error(`Could not start ${tag}: ${stderr}`);
  return stdout.trim();
}

export async function startImage(tag: string): Promise<void> {
  const probe = `fetch('${healthUrl(tag)}').then((r) => process.exit(r.ok ? 0 : 1))`;
  const container = startLockedDown(tag);
  try {
    const answers = () => docker('exec', container, 'node', '-e', probe).status === 0;
    if (!(await waitUntil(answers, 60, 1000))) {
      const { stdout, stderr } = docker('logs', container);
      throw new Error(`${tag} never became healthy:\n${stdout}${stderr}`);
    }
  } finally {
    docker('rm', '--force', container);
  }
}
