import { randomUUID } from 'node:crypto';

import { Valkey } from 'iovalkey';
import { afterEach, inject } from 'vitest';

import type { PrismaClient } from '../../src/.generated/prisma/client.ts';
import { prismaFrom } from '../../src/database/database.ts';
import { poolStore, type PoolStore } from '../../src/listening/pool-store.ts';
import { renderStore, type RenderStore } from '../../src/renders/render-store.ts';

const clients: Valkey[] = [];
const databases: PrismaClient[] = [];
afterEach(async () => {
  await Promise.all([
    ...clients.splice(0).map((client) => client.quit().catch(() => undefined)),
    ...databases.splice(0).map((client) => client.$disconnect().catch(() => undefined)),
  ]);
});

function closedAfterTest(client: PrismaClient | null): PrismaClient {
  if (!client) throw new Error('No database URL');
  databases.push(client);
  return client;
}

/** A client of the tests' Postgres, with every migration applied, closed after the test. */
export function database(): PrismaClient {
  return closedAfterTest(prismaFrom({ DATABASE_URL: inject('databaseUrl') }));
}

/** A Postgres that is never there: the port is closed. */
export function unreachableDatabase(): PrismaClient {
  return closedAfterTest(
    prismaFrom({ DATABASE_URL: 'postgresql://nobody:nothing@127.0.0.1:1/trombone-synth' }),
  );
}

/** A connection to the tests' Valkey, closed after the test, and a prefix no other test uses. */
export async function valkey(): Promise<{ valkey: Valkey; prefix: string }> {
  const client = new Valkey(inject('valkeyUrl'), {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    client.once('ready', resolve);
    client.once('error', reject);
  });
  return { valkey: client, prefix: `${randomUUID()}:` };
}

/** A Valkey that is never there: the port is closed. */
export function unreachableValkey(): Valkey {
  const client = new Valkey('redis://127.0.0.1:1', {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  client.on('error', () => undefined);
  clients.push(client);
  return client;
}

/** The tests' RustFS, in a bucket no other test uses. */
export function store(): RenderStore {
  return renderStore({ ...inject('storage'), bucket: `test-${randomUUID()}` });
}

/** A RustFS that is never there: the port is closed. */
export function unreachableStore(): RenderStore {
  return renderStore({ ...inject('storage'), url: 'http://127.0.0.1:1' });
}

/** The listening test's pools in the tests' RustFS, in a bucket no other test uses. */
export function pools(): PoolStore {
  return poolStore({ ...inject('storage'), bucket: `test-${randomUUID()}` });
}
