import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '../.generated/prisma/client.ts';
import { Database, prismaFrom } from './database.ts';

/** A client whose `SELECT 1` answers as each test says. */
function fakePrisma(answers: (() => Promise<unknown>)[]) {
  const queryRaw = vi.fn(() => (answers.shift() ?? (() => Promise.resolve([])))());
  const disconnect = vi.fn(() => Promise.resolve());
  const prisma = { $queryRaw: queryRaw, $disconnect: disconnect } as unknown as PrismaClient;
  return { prisma, queryRaw, disconnect };
}

const answer = () => Promise.resolve([{ '?column?': 1 }]);
const fail = () => Promise.reject(new Error('connection refused'));

describe('prismaFrom', () => {
  it('has no client without a database URL', () => {
    expect(prismaFrom({})).toBeNull();
    expect(prismaFrom({ DATABASE_URL: '' })).toBeNull();
  });
});

describe('Database', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is none without a database, and never queries', async () => {
    const database = new Database(null);

    await database.refresh();

    expect(database.state()).toBe('none');
  });

  it('is down until the database first answers, then up', async () => {
    const { prisma } = fakePrisma([answer]);
    const database = new Database(prisma);

    expect(database.state()).toBe('down');
    await database.refresh();

    expect(database.state()).toBe('up');
  });

  it('is down when the database does not answer', async () => {
    const { prisma } = fakePrisma([answer, fail]);
    const database = new Database(prisma);
    await database.refresh();

    await database.refresh();

    expect(database.state()).toBe('down');
  });

  it('reads again only after five seconds, without waiting for the reading', async () => {
    const { prisma, queryRaw } = fakePrisma([answer, fail]);
    const database = new Database(prisma);
    await database.refresh();

    vi.advanceTimersByTime(4999);
    expect(database.state()).toBe('up');
    expect(queryRaw).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(database.state()).toBe('up');
    expect(queryRaw).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      expect(database.state()).toBe('down');
    });
  });

  it('takes one reading at a time', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    const slow = () => promise;
    const { prisma, queryRaw } = fakePrisma([slow]);
    const database = new Database(prisma);

    const first = database.refresh();
    const second = database.refresh();
    database.state();
    resolve([]);
    await Promise.all([first, second]);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(database.state()).toBe('up');
  });

  it('reads the state when the app starts', async () => {
    const { prisma, queryRaw } = fakePrisma([answer]);
    const database = new Database(prisma);

    database.onApplicationBootstrap();

    expect(queryRaw).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(database.state()).toBe('up');
    });
  });

  it('closes the client when the app stops', async () => {
    const { prisma, disconnect } = fakePrisma([]);

    await new Database(prisma).onApplicationShutdown();

    expect(disconnect).toHaveBeenCalledOnce();
  });
});
