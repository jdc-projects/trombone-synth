/**
 * Starts the Valkey and RustFS of the local stack (infra/compose.yaml) for the integration tests,
 * on free ports and with credentials of their own, so they run beside a running stack.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import path from 'node:path';

import type { TestProject } from 'vitest/node';

import type { StorageConfig } from '../../src/renders/render-store.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    valkeyUrl: string;
    storage: StorageConfig;
  }
}

const compose = path.resolve(import.meta.dirname, '../../../../infra/compose.yaml');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => {
        resolve(port);
      });
    });
  });
}

export default async function setup(project: TestProject): Promise<() => void> {
  const [valkeyPort, storagePort] = await Promise.all([freePort(), freePort()]);
  const env = {
    ...process.env,
    VALKEY_PORT: String(valkeyPort),
    STORAGE_PORT: String(storagePort),
    STORAGE_ACCESS_KEY: randomBytes(8).toString('hex'),
    STORAGE_SECRET_KEY: randomBytes(16).toString('hex'),
  };
  const docker = (...args: string[]) => {
    const { status } = spawnSync(
      'docker',
      [
        'compose',
        '--project-name',
        `trombone-synth-api-test-${String(process.pid)}`,
        '-f',
        compose,
        ...args,
      ],
      { env, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    return status === 0;
  };
  const down = () => {
    docker('down', '--volumes');
  };

  if (!docker('up', '--detach', '--wait', 'valkey', 'storage')) {
    down();
    throw new Error('Valkey and RustFS did not start: is Docker running?');
  }
  project.provide('valkeyUrl', `redis://127.0.0.1:${String(valkeyPort)}`);
  project.provide('storage', {
    url: `http://127.0.0.1:${String(storagePort)}`,
    bucket: 'trombone-synth',
    accessKey: env.STORAGE_ACCESS_KEY,
    secretKey: env.STORAGE_SECRET_KEY,
  });
  return down;
}
