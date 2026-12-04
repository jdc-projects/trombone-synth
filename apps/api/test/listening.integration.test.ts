import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { listeningResultsSchema, pairSchema, voteResultSchema } from '@trombone-synth/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { Database, PRISMA } from '../src/database/database.ts';
import { VoteTotals } from '../src/database/vote-totals.ts';
import { CURRENT_POOL, LISTENING_PAIRS } from '../src/listening/listening.service.ts';
import {
  LISTENING_LIMITS,
  ListeningPairs,
  ListeningRefusal,
  type IssuedPair,
} from '../src/listening/pairs.ts';
import { VALKEY } from '../src/renders/backends.ts';
import { createTestApp } from './create-test-app.ts';
import { CurrentPool } from '../src/listening/current-pool.ts';
import { database, pools, unreachableDatabase, valkey } from './support/backends.ts';
import { fixturePool } from './support/listening.ts';

const apps: NestFastifyApplication[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function pairs(seconds = 0.6, start = 1_000_000) {
  const clock = { now: start };
  const { pool } = await fixturePool(seconds);
  const state = await valkey();
  const issuer = new ListeningPairs({ ...state, now: () => clock.now });
  return {
    clock,
    pairs: {
      issue: (round: string | undefined, client: string) => issuer.issue(pool, round, client),
      answer: issuer.answer.bind(issuer),
      restore: (pair: string, issued: IssuedPair) => issuer.restore(pair, issued, 'client'),
    },
  };
}

const refusal = async (pending: Promise<unknown>) => {
  const error = await pending.catch((caught: unknown) => caught);
  return error instanceof ListeningRefusal ? error.reason : error;
};

describe('ListeningPairs', () => {
  it('issues two clips of one passage from different sources', async () => {
    const { pairs: issuer } = await pairs();

    for (let index = 0; index < 20; index += 1) {
      const { a, b } = await issuer.issue(undefined, `client-${String(index)}`);
      expect(a.passage).toBe(b.passage);
      expect(a.source).not.toBe(b.source);
    }
  });

  it('gives a round each passage before any again', async () => {
    const { pairs: issuer } = await pairs();

    const first = await issuer.issue(undefined, 'client');
    const second = await issuer.issue(first.round, 'client');

    expect(second.round).toBe(first.round);
    expect(new Set([first.a.passage, second.a.passage])).toEqual(
      new Set(['clockwork-1', 'clockwork-2']),
    );
    expect((await issuer.issue(first.round, 'client')).round).toBe(first.round);
  });

  it('takes one answer for a pair, once its clips could be heard', async () => {
    const { pairs: issuer, clock } = await pairs(2);
    const { id, a } = await issuer.issue(undefined, 'client');

    clock.now += 1000;
    expect(await refusal(issuer.answer(id, 'client'))).toBe('early');
    clock.now += 1000 - LISTENING_LIMITS.earlyMs;
    expect((await issuer.answer(id, 'client')).a).toEqual(a);
    expect(await refusal(issuer.answer(id, 'client'))).toBe('unknown');
  });

  it('refuses a pair it never issued', async () => {
    const { pairs: issuer } = await pairs();

    expect(await refusal(issuer.answer('0'.repeat(32), 'client'))).toBe('unknown');
  });

  it('takes a restored pair again at once', async () => {
    const { pairs: issuer, clock } = await pairs(2);
    const { id } = await issuer.issue(undefined, 'client');
    clock.now += 2000;
    const issued = await issuer.answer(id, 'client');

    await issuer.restore(id, issued);

    expect((await issuer.answer(id, 'client')).a).toEqual(issued.a);
  });

  it('limits the pairs one client asks for a minute', async () => {
    const { pairs: issuer, clock } = await pairs();
    for (let index = 0; index < LISTENING_LIMITS.pairsPerMinute; index += 1) {
      await issuer.issue(undefined, 'busy');
    }

    expect(await refusal(issuer.issue(undefined, 'busy'))).toBe('rate');
    expect(await refusal(issuer.issue(undefined, 'other'))).not.toBe('rate');
    clock.now += 60_001;
    expect(await refusal(issuer.issue(undefined, 'busy'))).not.toBe('rate');
  });

  it('limits the votes one client casts an hour, keeping the pair', async () => {
    const { pairs: issuer, clock } = await pairs(0.1);
    for (let index = 0; index < LISTENING_LIMITS.votesPerHour; index += 1) {
      clock.now += 60_000 / LISTENING_LIMITS.pairsPerMinute;
      const { id } = await issuer.issue(undefined, 'busy');
      await issuer.answer(id, 'busy');
    }
    clock.now += 60_000;
    const { id } = await issuer.issue(undefined, 'busy');

    expect(await refusal(issuer.answer(id, 'busy'))).toBe('rate');
    expect(await refusal(issuer.answer(id, 'other'))).not.toBe('unknown');
  });

  it('gives back the vote of a pair put back', async () => {
    const { pairs: issuer, clock } = await pairs(0.1);
    let last: { id: string; issued: IssuedPair } | undefined;
    for (let index = 0; index < LISTENING_LIMITS.votesPerHour; index += 1) {
      clock.now += 60_000 / LISTENING_LIMITS.pairsPerMinute;
      const { id } = await issuer.issue(undefined, 'client');
      last = { id, issued: await issuer.answer(id, 'client') };
    }

    await issuer.restore(last?.id ?? '', last?.issued as IssuedPair);

    expect((await issuer.answer(last?.id ?? '', 'client')).a).toEqual(last?.issued.a);
  });

  it('has nothing to pair from a pool of one source', async () => {
    const { pool } = await fixturePool();
    const lonely = { ...pool, clips: pool.clips.filter(({ source }) => source === 'sampled') };
    const issuer = new ListeningPairs(await valkey());

    expect(await refusal(issuer.issue(lonely, undefined, 'client'))).toBe('unready');
  });
});

describe('the listening test over HTTP', () => {
  async function app(prisma = database()) {
    const { current, pool } = await fixturePool();
    const state = await valkey();
    const created = await createTestApp([
      [PRISMA, prisma],
      [VALKEY, state.valkey],
      [CURRENT_POOL, current],
      [LISTENING_PAIRS, new ListeningPairs(state)],
    ]);
    apps.push(created);
    // The database is down until it first answers.
    await created.get(Database).refresh();
    return { app: created, clips: pool.clips };
  }

  const pairOf = async (server: NestFastifyApplication, round?: string) => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/listening/pairs',
      payload: round ? { round } : {},
    });
    return {
      response,
      pair: response.statusCode === 201 ? pairSchema.parse(response.json()) : undefined,
    };
  };

  const vote = (server: NestFastifyApplication, pair: string, pick: 'a' | 'b') =>
    server.inject({ method: 'POST', url: '/api/v1/listening/votes', payload: { pair, pick } });

  it('plays a pair, counts the vote, reveals the sources and ranks them', async () => {
    const { app: server, clips } = await app();
    const before = listeningResultsSchema.parse(
      (await server.inject({ method: 'GET', url: '/api/v1/listening/results' })).json(),
    ).votes;
    const { response } = await pairOf(server);
    expect(response.statusCode).toBe(201);
    const pair = pairSchema.parse(response.json());

    expect(response.body).not.toMatch(/sampled|professional|mine|model-|default/);
    expect(pair.seconds).toBeCloseTo(0.6);
    const clip = await server.inject({ method: 'GET', url: pair.a });
    expect(clip.statusCode).toBe(200);
    expect(clip.headers['content-type']).toBe('audio/flac');
    expect(clip.headers['cache-control']).toBe('private, max-age=86400, immutable');
    expect(clip.body).toMatch(/^fLaC/);

    expect((await vote(server, pair.id, 'a')).statusCode).toBe(422);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const counted = await vote(server, pair.id, 'a');
    expect(counted.statusCode).toBe(200);
    const { a, b } = voteResultSchema.parse(counted.json());
    expect([a.source, a.variant]).not.toEqual([b.source, b.variant]);
    expect((await vote(server, pair.id, 'b')).statusCode).toBe(404);

    // The results are cached, but a vote on this replica clears them.
    const results = await server.inject({ method: 'GET', url: '/api/v1/listening/results' });
    expect(results.statusCode).toBe(200);
    expect(results.headers['cache-control']).toBe('no-cache');
    const { votes, standings } = listeningResultsSchema.parse(results.json());
    // Other tests count votes in the same database meanwhile.
    expect(votes).toBeGreaterThan(before);
    // Each source voted on is ranked, by what made it; only the sampled trombone has no release.
    for (const made of [a, b]) {
      expect(standings.map(({ source, variant }) => ({ source, variant }))).toContainEqual(made);
    }
    for (const { source, release } of standings)
      expect(release === null).toBe(source === 'sampled');
    for (const { id } of clips) expect(results.body).not.toContain(id);
    expect(results.body).not.toContain('/clips/');
  });

  it('ranks only the sources the test compares', async () => {
    const prisma = database();
    const { app: server } = await app(prisma);
    await new VoteTotals(prisma).record({
      voice: 'open',
      tune: randomUUID(),
      winner: { source: 'recording', release: '' },
      loser: { source: 'sampled', release: '' },
    });

    const response = await server.inject({ method: 'GET', url: '/api/v1/listening/results' });

    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('recording');
  });

  it('continues a round across pairs', async () => {
    const { app: server } = await app();
    const first = await pairOf(server);
    const second = await pairOf(server, first.pair?.round);

    expect(second.pair?.round).toBe(first.pair?.round);
  });

  it.each([
    ['a malformed pair id', { pair: 'nope', pick: 'a' }],
    ['a pick that is neither', { pair: 'a'.repeat(32), pick: 'c' }],
  ])('refuses %s with 400', async (_, payload) => {
    const { app: server } = await app();

    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/listening/votes',
      payload,
    });

    expect(response.statusCode).toBe(400);
  });

  it('answers 404 for a clip not in the pool', async () => {
    const { app: server } = await app();

    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/listening/clips/0123456789abcdef',
    });

    expect(response.statusCode).toBe(404);
    // Not kept: the clip may be there once this replica finds the pool.
    expect(response.headers['cache-control']).toBeUndefined();
  });

  it('is not ready until the pool is built', async () => {
    const state = await valkey();
    const current = new CurrentPool({ store: pools(), key: 'e'.repeat(32), sources: [] });
    const created = await createTestApp([
      [PRISMA, database()],
      [VALKEY, state.valkey],
      [CURRENT_POOL, current],
      [LISTENING_PAIRS, new ListeningPairs(state)],
    ]);
    apps.push(created);
    // The database is down until it first answers.
    await created.get(Database).refresh();

    const { response } = await pairOf(created);

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ message: 'The listening test is not ready yet.' });
  });

  it('stops voting while the database is down, and serves melodies still', async () => {
    const { app: server } = await app(unreachableDatabase());

    expect((await pairOf(server)).response.statusCode).toBe(503);
    expect(
      (await server.inject({ method: 'GET', url: '/api/v1/listening/results' })).statusCode,
    ).toBe(503);
    expect((await server.inject({ method: 'GET', url: '/api/v1/melodies' })).statusCode).toBe(200);
  });

  it('is off without a pool', async () => {
    const created = await createTestApp([
      [CURRENT_POOL, null],
      [LISTENING_PAIRS, null],
    ]);
    apps.push(created);

    const response = await created.inject({
      method: 'POST',
      url: '/api/v1/listening/pairs',
      payload: {},
    });

    expect(response.statusCode).toBe(503);
  });
});
