import {
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../database/database.ts';
import { DatabaseUnavailableError, type Vote, type VoteTotals } from '../database/vote-totals.ts';
import type { CurrentPool } from './current-pool.ts';
import { ListeningService, RESULTS_MS } from './listening.service.ts';
import { ListeningRefusal, type Clip, type IssuedPair, type ListeningPairs } from './pairs.ts';
import { ExpectedUnavailable, isServerFault } from '../observability/error-reporting.filter.ts';
import type { MadeBy, Pool } from './pool.ts';

const sampled: MadeBy = { source: 'sampled', voice: null, variant: null, release: null };
const mine: MadeBy = { source: 'mine', voice: 'open', variant: 'larger', release: 'model-mine-2' };
const clipOf = (id: string, made: MadeBy): Clip => ({ id, passage: 'clockwork-1', ...made });

const pool: Pool = {
  key: 'key',
  builtAt: '2026-12-04T00:00:00.000Z',
  loudnessLufs: -20,
  passages: [{ id: 'clockwork-1', tune: 'clockwork', start: 0, end: 9 }],
  clips: [clipOf('aaa', sampled), clipOf('bbb', mine)],
};

const issued: IssuedPair = {
  a: clipOf('aaa', sampled),
  b: clipOf('bbb', mine),
  tune: 'clockwork',
  issuedAt: 0,
  minimumMs: 8500,
};

type Total = Awaited<ReturnType<VoteTotals['all']>>[number];
const total = (winner: string, loser: string, votes: number): Total => ({
  voice: 'open',
  tune: 'clockwork',
  winner: { source: winner, release: winner === 'sampled' ? '' : `model-${winner}-2` },
  loser: { source: loser, release: loser === 'sampled' ? '' : `model-${loser}-2` },
  votes,
});

interface Fakes {
  ready?: Pool | undefined | Error;
  state?: 'up' | 'down' | 'none';
  answer?: () => Promise<IssuedPair>;
  issue?: () => Promise<Awaited<ReturnType<ListeningPairs['issue']>>>;
  record?: (vote: Vote) => Promise<void>;
  all?: () => Promise<Total[]>;
  restore?: () => Promise<void>;
  clip?: () => Promise<Buffer | undefined>;
  withPairs?: boolean;
  withPool?: boolean;
}

function service(fakes: Fakes = {}) {
  const calls = { issue: [] as unknown[][], restored: [] as string[], recorded: [] as Vote[] };
  const ready = 'ready' in fakes ? fakes.ready : pool;
  const current = {
    sources: [sampled, mine],
    pool: () => (ready instanceof Error ? Promise.reject(ready) : Promise.resolve(ready)),
    clip: (id: string) =>
      fakes.clip ? fakes.clip() : Promise.resolve(id === 'aaa' ? Buffer.from('fLaC') : undefined),
  } as unknown as CurrentPool;
  const pairs = {
    issue: (...args: unknown[]) => {
      calls.issue.push(args);
      return fakes.issue
        ? fakes.issue()
        : Promise.resolve({ round: 'r', id: 'p', a: issued.a, b: issued.b, seconds: 9 });
    },
    answer: fakes.answer ?? (() => Promise.resolve(issued)),
    restore: (pair: string, _: IssuedPair, client: string) => {
      calls.restored.push(`${pair} for ${client}`);
      return fakes.restore ? fakes.restore() : Promise.resolve();
    },
  } as unknown as ListeningPairs;
  const totals = {
    record:
      fakes.record ??
      ((vote: Vote) => {
        calls.recorded.push(vote);
        return Promise.resolve();
      }),
    all: fakes.all ?? (() => Promise.resolve([])),
  } as unknown as VoteTotals;
  const database = { state: () => fakes.state ?? 'up' } as unknown as Database;
  const listening = new ListeningService(
    fakes.withPool === false ? null : current,
    fakes.withPairs === false ? null : pairs,
    totals,
    database,
  );
  return { listening, calls };
}

const refused = (reason: 'rate' | 'unknown' | 'early' | 'unready') =>
  Promise.reject(new ListeningRefusal(reason, `refused: ${reason}`));

afterEach(() => {
  vi.useRealTimers();
});

/** The error a call fails with. */
const failure = (pending: Promise<unknown>) =>
  pending.then(
    () => undefined,
    (error: unknown) => error,
  );

/** What a 503 reported to Sentry gives as its cause; any other error has none. */
const reportedCause = (error: unknown) =>
  error instanceof ServiceUnavailableException && isServerFault(error) ? error.cause : undefined;

describe('ListeningService.pair', () => {
  it('gives the clips’ URLs and length, and nothing of what made them', async () => {
    const { listening, calls } = service();

    expect(await listening.pair({ round: 'abc' }, 'client')).toEqual({
      round: 'r',
      id: 'p',
      a: '/api/v1/listening/clips/aaa',
      b: '/api/v1/listening/clips/bbb',
      seconds: 9,
    });
    expect(calls.issue).toEqual([[pool, 'abc', 'client']]);
  });

  it.each([
    ['without Valkey', { withPairs: false }],
    ['while the database is down', { state: 'down' as const }],
    ['without a database', { state: 'none' as const }],
  ])('is unavailable %s', async (_, fakes) => {
    const { listening, calls } = service(fakes);

    const error = await failure(listening.pair({}, 'client'));
    expect(error).toBeInstanceOf(ExpectedUnavailable);
    expect((error as Error).message).toBe('Voting is unavailable just now.');
    expect(calls.issue).toEqual([]);
  });

  it.each([
    ['the pool is not built', { ready: undefined }],
    ['there is no store', { withPool: false }],
  ])('is not ready, as expected, while %s', async (_, fakes) => {
    const { listening } = service(fakes);

    const error = await failure(listening.pair({}, 'client'));
    expect(error).toBeInstanceOf(ExpectedUnavailable);
    expect((error as Error).message).toBe('The listening test is not ready yet.');
    expect(isServerFault(error)).toBe(false);
  });

  it('reports a store it cannot reach, with why', async () => {
    const unreachable = new Error('unreachable');
    const { listening } = service({ ready: unreachable });

    const error = await failure(listening.pair({}, 'client'));
    expect(reportedCause(error)).toBe(unreachable);
    expect((error as Error).message).toBe('The listening test cannot be reached just now.');
    // The same failure, kept and handed to the next caller, is not reported again.
    expect(await failure(listening.pair({}, 'client'))).toBeInstanceOf(ExpectedUnavailable);
  });

  it('is not ready, as expected, while the pool has nothing to compare', async () => {
    const { listening } = service({ issue: () => refused('unready') });

    await expect(listening.pair({}, 'client')).rejects.toThrow(ExpectedUnavailable);
  });

  it('answers 429 over the limit', async () => {
    const { listening } = service({ issue: () => refused('rate') });

    const error = await listening.pair({}, 'client').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
  });
});

describe('ListeningService.pair failures', () => {
  it('passes on a failure that is not a refusal', async () => {
    const { listening } = service({ issue: () => Promise.reject(new Error('broken')) });

    await expect(listening.pair({}, 'client')).rejects.toThrow('broken');
  });
});

describe('ListeningService.vote', () => {
  it.each([
    ['a', { source: 'sampled', release: '' }, { source: 'mine', release: 'model-mine-2' }],
    ['b', { source: 'mine', release: 'model-mine-2' }, { source: 'sampled', release: '' }],
  ] as const)('counts a vote for %s and reveals both clips', async (pick, winner, loser) => {
    const { listening, calls } = service();

    expect(await listening.vote({ pair: 'p', pick }, 'client')).toEqual({
      a: { source: 'sampled', variant: null },
      b: { source: 'mine', variant: 'larger' },
    });
    expect(calls.recorded).toEqual([{ voice: 'open', tune: 'clockwork', winner, loser }]);
  });

  it.each([
    ['unknown', NotFoundException],
    ['early', UnprocessableEntityException],
  ] as const)('refuses a pair that is %s', async (reason, kind) => {
    const { listening, calls } = service({ answer: () => refused(reason) });

    await expect(listening.vote({ pair: 'p', pick: 'a' }, 'client')).rejects.toThrow(kind);
    expect(calls.recorded).toEqual([]);
  });

  it('is unavailable without Valkey', async () => {
    const { listening } = service({ withPairs: false });

    await expect(listening.vote({ pair: 'p', pick: 'a' }, 'client')).rejects.toThrow(
      ExpectedUnavailable,
    );
  });

  it('puts the pair back, unreported, when the database is down', async () => {
    const { listening, calls } = service({
      record: () => Promise.reject(new DatabaseUnavailableError()),
    });

    await expect(listening.vote({ pair: 'p', pick: 'a' }, 'client')).rejects.toThrow(
      ExpectedUnavailable,
    );
    expect(calls.restored).toEqual(['p for client']);
  });

  it('reports the vote lost when the pair cannot be put back, with both failures', async () => {
    const down = new DatabaseUnavailableError();
    const gone = new Error('Valkey went away');
    const { listening } = service({
      record: () => Promise.reject(down),
      restore: () => Promise.reject(gone),
    });

    const cause = reportedCause(await failure(listening.vote({ pair: 'p', pick: 'a' }, 'client')));
    expect(cause).toBeInstanceOf(AggregateError);
    expect((cause as AggregateError).errors).toEqual([down, gone]);
  });

  it('does not put the pair back after any other failure', async () => {
    const { listening, calls } = service({ record: () => Promise.reject(new Error('broken')) });

    await expect(listening.vote({ pair: 'p', pick: 'a' }, 'client')).rejects.toThrow('broken');
    expect(calls.restored).toEqual([]);
  });
});

describe('ListeningService.clip', () => {
  it('serves a clip of the pool', async () => {
    expect(await service().listening.clip('aaa')).toEqual(Buffer.from('fLaC'));
  });

  it.each([
    ['a clip not in it', {}],
    ['any clip without a store', { withPool: false }],
  ])('answers 404 for %s', async (_, fakes) => {
    await expect(service(fakes).listening.clip('zzz')).rejects.toThrow(NotFoundException);
  });

  it('answers 503 when the clips cannot be reached', async () => {
    const unreachable = new Error('unreachable');
    const { listening } = service({ clip: () => Promise.reject(unreachable) });

    const error = await failure(listening.clip('aaa'));
    expect(reportedCause(error)).toBe(unreachable);
    expect((error as Error).message).toBe('The clips cannot be reached just now.');
  });
});

describe('ListeningService.results', () => {
  it('ranks the compared sources, naming each release’s variant', async () => {
    const { listening } = service({
      all: () =>
        Promise.resolve([
          total('mine', 'sampled', 6),
          total('sampled', 'mine', 2),
          total('recording', 'sampled', 50),
          total('professional', 'recording', 50),
          { ...total('professional', 'sampled', 50), voice: 'cup' },
        ]),
    });

    const { votes, standings } = await listening.results();

    expect(votes).toBe(8);
    expect(standings).toMatchObject([
      { source: 'mine', variant: 'larger', release: 'model-mine-2', votes: 8 },
      { source: 'sampled', variant: null, release: null, strength: 0, overSampled: null },
    ]);
    expect(standings[0]?.overSampled).toEqual({ picked: 6, of: 8 });
  });

  it('names no variant for a release no longer deployed', async () => {
    const { listening } = service({
      all: () => Promise.resolve([total('professional', 'sampled', 1)]),
    });

    const { standings } = await listening.results();

    expect(standings.find(({ source }) => source === 'professional')).toMatchObject({
      variant: null,
      release: 'model-professional-2',
    });
  });

  it('reads the totals again only once they are old, or after a vote', async () => {
    vi.useFakeTimers();
    let reads = 0;
    const { listening } = service({
      all: () => {
        reads += 1;
        return Promise.resolve([]);
      },
    });

    await listening.results();
    vi.advanceTimersByTime(RESULTS_MS - 1);
    await listening.results();
    expect(reads).toBe(1);

    vi.advanceTimersByTime(1);
    await listening.results();
    expect(reads).toBe(2);

    await listening.vote({ pair: 'p', pick: 'a' }, 'client');
    await listening.results();
    expect(reads).toBe(3);
  });

  it('answers 503 while the database is down, and reads again next time', async () => {
    let down = true;
    const { listening } = service({
      all: () => (down ? Promise.reject(new DatabaseUnavailableError()) : Promise.resolve([])),
    });

    await expect(listening.results()).rejects.toThrow(ExpectedUnavailable);
    down = false;
    expect(await listening.results()).toEqual({ votes: 0, standings: [] });
  });

  it('passes on any other failure', async () => {
    const { listening } = service({ all: () => Promise.reject(new Error('broken')) });

    await expect(listening.results()).rejects.toThrow('broken');
  });
});
