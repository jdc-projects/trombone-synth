/**
 * Run the local stack behind Traefik.
 *
 *   stack.ts <dev|start> [--only <app>] [-- <command>]
 *
 * With `-- <command>`, the command runs once the stack is up and the stack stops afterwards.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import routes from '../../infra/routing/routes.json' with { type: 'json' };
import { proxyConfig } from './proxy-config.ts';
import { repoRoot } from './repo.ts';

const separator = process.argv.indexOf('--');
const own = process.argv.slice(2, separator === -1 ? undefined : separator);
const command = separator === -1 ? [] : process.argv.slice(separator + 1);
const { values, positionals } = parseArgs({
  args: own,
  allowPositionals: true,
  options: { only: { type: 'string' } },
});
const mode = positionals[0];
if (mode !== 'dev' && mode !== 'start') throw new Error('Usage: stack.ts <dev|start>');

const proxyUrl = `http://localhost:${process.env['PROXY_PORT'] ?? '8080'}`;
const generated = path.join(repoRoot, '.generated/traefik');
await mkdir(generated, { recursive: true });
await writeFile(
  path.join(generated, 'dynamic.yml'),
  JSON.stringify(proxyConfig(routes, 'host.docker.internal'), null, 2),
);

// Valkey, RustFS and Postgres in containers, which the API reaches on the host's ports. The
// credentials guard nothing but local renders and votes.
const backends = {
  VALKEY_PORT: process.env['VALKEY_PORT'] ?? '6379',
  STORAGE_PORT: process.env['STORAGE_PORT'] ?? '9000',
  STORAGE_ACCESS_KEY: 'local-renders',
  STORAGE_SECRET_KEY: 'local-renders-only',
  DATABASE_PORT: process.env['DATABASE_PORT'] ?? '5432',
  DATABASE_PASSWORD: 'local-votes-only',
};
const databaseUrl = `postgresql://trombone_synth:${backends.DATABASE_PASSWORD}@localhost:${backends.DATABASE_PORT}/trombone_synth`;
const env = { ...process.env, ...backends };

// Docker Desktop and Podman resolve host.docker.internal themselves; Linux engines need telling.
const overrides = process.platform === 'linux' ? ['-f', 'infra/compose.linux.yaml'] : [];
const compose = ['compose', '-f', 'infra/compose.yaml', ...overrides];
const docker = (args: string[]) =>
  spawnSync('docker', [...compose, ...args], { cwd: repoRoot, env, stdio: 'inherit' }).status;
if (docker(['up', '--detach', '--wait']) !== 0) {
  docker(['down']);
  process.exit(1);
}
// The schema as the migrations leave it, as the deploy's migration job does.
const migrate = spawnSync('npm', ['run', 'migrate', '-w', '@trombone-synth/api'], {
  cwd: repoRoot,
  env: { ...env, DATABASE_URL: databaseUrl },
  stdio: 'inherit',
});
if (migrate.status !== 0) {
  docker(['down']);
  process.exit(1);
}

const filter = `--filter=@trombone-synth/${values.only ?? '*'}`;
const appEnv = {
  ...env,
  HOSTNAME: '0.0.0.0',
  VALKEY_URL: `redis://localhost:${backends.VALKEY_PORT}`,
  STORAGE_URL: `http://localhost:${backends.STORAGE_PORT}`,
  DATABASE_URL: databaseUrl,
  // The API renders on the worker that `turbo run dev|start` serves locally, both reading the
  // same models: apps/model/models unless MODELS_DIR (the e2e fixture) says otherwise.
  RUNPOD_ENDPOINT_URL: process.env['RUNPOD_ENDPOINT_URL'] ?? 'http://localhost:3002',
  ...(process.env['MODELS_DIR'] ? { TROMBONE_MODELS: process.env['MODELS_DIR'] } : {}),
  // One short tune: the local worker renders on the CPU, and the deploy's pool has five.
  LISTENING_TUNES: process.env['LISTENING_TUNES'] ?? 'legato-phrase',
};
const apps = spawn('npx', ['turbo', 'run', mode, filter], {
  cwd: repoRoot,
  stdio: 'inherit',
  // Servers must accept connections from the proxy container. Kubernetes sets HOSTNAME to the pod
  // name, which Next.js would otherwise bind to.
  env: appEnv,
  // Its own process group, so every child server can be stopped together.
  detached: true,
});

function stopGroup(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch (error) {
    // The group may already have finished.
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

let stopping = false;
function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  stopGroup(apps.pid);
  docker(['down']);
  process.exit(code);
}
process.on('SIGINT', () => {
  stop(0);
});
process.on('SIGTERM', () => {
  stop(0);
});
apps.on('exit', (code) => {
  stop(code ?? 1);
});

/** Waits for `url` to answer well, or with `anyAnswer` to answer at all. */
async function waitFor(url: string, { anyAnswer = false, attempts = 120 } = {}): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const ok = await fetch(url).then(
      (response) => anyAnswer || response.ok,
      () => false,
    );
    if (ok) return;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/**
 * The listening test's pool, built on the local worker as the deploy's job builds it on the
 * endpoint; once built, it is there until the models change.
 */
async function buildPool(): Promise<number> {
  // The local worker listens only once its models are loaded, which can take minutes.
  await waitFor(appEnv.RUNPOD_ENDPOINT_URL, { anyAnswer: true, attempts: 600 });
  const pool = spawn('npm', ['run', 'listening:pool', '-w', '@trombone-synth/api'], {
    cwd: repoRoot,
    env: appEnv,
    stdio: 'inherit',
  });
  return new Promise((resolve) => {
    pool.on('exit', (code) => {
      if (code !== 0) console.warn('The listening test’s pool could not be built.');
      resolve(code ?? 1);
    });
  });
}

// Only ever on the local worker, never a paid endpoint; `LISTENING_POOL=off` leaves it out.
const buildsPool = !process.env['RUNPOD_ENDPOINT_URL'] && process.env['LISTENING_POOL'] !== 'off';
const up = () => Promise.all([waitFor(`${proxyUrl}/api/v1/health`), waitFor(proxyUrl)]);
if (command.length === 0) {
  // The stack serves while the pool is built, and without it if it cannot be. Nothing else waits
  // for the API: with `--only web` there is none.
  if (buildsPool)
    up()
      .then(buildPool)
      .catch(() => undefined);
} else {
  const [bin, ...args] = command as [string, ...string[]];
  try {
    await up();
    // Built before the command runs, so the two do not take turns on the one local worker.
    if (buildsPool && (await buildPool()) !== 0) throw new Error('No listening pool');
    const child = spawn(bin, args, { cwd: repoRoot, stdio: 'inherit' });
    child.on('exit', (code) => {
      stop(code ?? 1);
    });
  } catch (error) {
    console.error(error);
    stop(1);
  }
}
