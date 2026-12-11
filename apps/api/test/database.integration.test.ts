import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { describe, expect, inject, it } from 'vitest';

import { Database, prismaFrom } from '../src/database/database.ts';
import { DatabaseUnavailableError, type Vote, VoteTotals } from '../src/database/vote-totals.ts';
import { PRISMA } from '../src/database/database.ts';
import { createTestApp } from './create-test-app.ts';
import { database, unreachableDatabase } from './support/backends.ts';

/** A vote in a passage no other test uses, so its totals are its own. */
function vote(winner = 'professional', loser = 'sampled'): Vote {
  return {
    voice: 'open',
    tune: randomUUID(),
    winner: { source: winner, release: winner === 'sampled' ? '' : 'v1' },
    loser: { source: loser, release: loser === 'sampled' ? '' : 'v1' },
  };
}

describe('the database', () => {
  // Runs the Prisma CLI, which can take several seconds on a busy CI runner.
  it(
    'has no drift between the schema and the migrations applied to it',
    { timeout: 30_000 },
    () => {
      const { status, stdout, stderr } = spawnSync(
        'npx',
        [
          'prisma',
          'migrate',
          'diff',
          '--from-config-datasource',
          '--to-schema',
          'prisma/schema.prisma',
          '--exit-code',
        ],
        {
          cwd: path.resolve(import.meta.dirname, '..'),
          env: { ...process.env, DATABASE_URL: inject('databaseUrl') },
          encoding: 'utf8',
        },
      );

      expect({ status, stdout, stderr }).toMatchObject({ status: 0 });
    },
  );

  it('keeps nothing but totals and the record of kept renders', async () => {
    const prisma = database();

    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
      ORDER BY table_name`;
    const columns = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'vote_totals'
      ORDER BY column_name`;

    expect(tables.map(({ table_name }) => table_name)).toEqual([
      '_prisma_migrations',
      'kept_renders',
      'vote_totals',
    ]);
    expect(columns.map(({ column_name }) => column_name)).toEqual([
      'loser_release',
      'loser_source',
      'tune',
      'voice',
      'votes',
      'winner_release',
      'winner_source',
    ]);
  });
});

describe('VoteTotals', () => {
  it('counts every one of many votes arriving together', async () => {
    const totals = new VoteTotals(database());
    const cast = vote();

    await Promise.all(Array.from({ length: 50 }, () => totals.record(cast)));

    const mine = (await totals.all()).filter(({ tune }) => tune === cast.tune);
    expect(mine).toEqual([{ ...cast, votes: 50 }]);
  });

  it('counts each way round a pair apart', async () => {
    const totals = new VoteTotals(database());
    const one = vote('professional', 'sampled');
    const other = { ...one, winner: one.loser, loser: one.winner };

    await totals.record(one);
    await totals.record(other);
    await totals.record(other);

    const mine = (await totals.all()).filter(({ tune }) => tune === one.tune);
    expect(mine).toHaveLength(2);
    expect(mine).toContainEqual({ ...one, votes: 1 });
    expect(mine).toContainEqual({ ...other, votes: 2 });
  });

  it('says the database is unavailable when it cannot be reached', async () => {
    const totals = new VoteTotals(unreachableDatabase());

    await expect(totals.record(vote())).rejects.toBeInstanceOf(DatabaseUnavailableError);
    await expect(totals.all()).rejects.toBeInstanceOf(DatabaseUnavailableError);
  });

  it('reports a fault that is not an outage as it is', async () => {
    // The server's own database, which answers but has no table of votes. Renaming the table
    // instead would fail the other test files using it meanwhile.
    const url = new URL(inject('databaseUrl'));
    url.pathname = '/postgres';
    const prisma = prismaFrom({ DATABASE_URL: url.toString() });
    try {
      const error = await new VoteTotals(prisma).all().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(DatabaseUnavailableError);
    } finally {
      await prisma?.$disconnect();
    }
  });

  it('says the database is unavailable when there is none', async () => {
    await expect(new VoteTotals(null).record(vote())).rejects.toBeInstanceOf(
      DatabaseUnavailableError,
    );
  });
});

describe('Database', () => {
  it('reads up from a database that answers', async () => {
    const state = new Database(database());

    await state.refresh();

    expect(state.state()).toBe('up');
  });

  it('reads down from one that does not', async () => {
    const state = new Database(unreachableDatabase());

    await state.refresh();

    expect(state.state()).toBe('down');
  });

  it('keeps the API ready and serving, reporting the database down, while it is unreachable', async () => {
    const app = await createTestApp([[PRISMA, unreachableDatabase()]]);
    try {
      await app.get(Database).refresh();
      const started = performance.now();

      const response = await app.inject({ method: 'GET', url: '/api/v1/health' });

      expect(performance.now() - started).toBeLessThan(500);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ok', database: 'down' });
      const melodies = await app.inject({ method: 'GET', url: '/api/v1/melodies' });
      expect(melodies.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
