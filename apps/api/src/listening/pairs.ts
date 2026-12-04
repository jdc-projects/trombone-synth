import { randomBytes, randomInt } from 'node:crypto';

import type { Valkey } from 'iovalkey';

import type { Pool } from './pool.ts';

/** A clip of an issued pair, and what made it. */
export type Clip = Pool['clips'][number];

/** Limits on the test: docs/specs/architecture/api.md#listening-test. */
export const LISTENING_LIMITS = {
  /** Pairs one client may ask for a minute. */
  pairsPerMinute: 30,
  /** Votes one client may cast an hour. */
  votesPerHour: 200,
  /** How long an issued pair can be answered, and a round remembers its passages. */
  keepMs: 3_600_000,
  /** A vote this much sooner than the longer clip's length is still counted: players start late. */
  earlyMs: 500,
};

/** An issued pair, as Valkey holds it until it is answered. */
export interface IssuedPair {
  a: Clip;
  b: Clip;
  tune: string;
  issuedAt: number;
  /** How long after it was issued it may first be answered. */
  minimumMs: number;
}

type Refusal = 'rate' | 'unknown' | 'early' | 'unready';

export class ListeningRefusal extends Error {
  readonly reason: Refusal;

  constructor(reason: Refusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

const id = () => randomBytes(16).toString('hex');

/**
 * Takes a client's allowance, records the passage in the round and keeps the pair, at once, so
 * replicas cannot all pass the limit.
 */
const ISSUE = `
local now = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 60000)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 'rate' end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], 60000)
redis.call('SADD', KEYS[2], ARGV[4])
redis.call('PEXPIRE', KEYS[2], ARGV[5])
redis.call('SET', KEYS[3], ARGV[6], 'PX', ARGV[5])
return 'issued'
`;

/**
 * Takes an answer: the pair must have been issued, not answered, and not answered sooner than its
 * clips could be heard, and the client must be within its allowance. Only then is the pair taken,
 * so it is answered once.
 */
const ANSWER = `
local pair = redis.call('GET', KEYS[1])
if not pair then return {'unknown'} end
local issued = cjson.decode(pair)
if tonumber(ARGV[1]) < issued.issuedAt + issued.minimumMs then return {'early'} end
local count = redis.call('INCR', KEYS[2])
if count == 1 then redis.call('PEXPIRE', KEYS[2], 3600000) end
if count > tonumber(ARGV[2]) then return {'rate'} end
redis.call('DEL', KEYS[1])
return {'answered', pair}
`;

interface ListeningPairsOptions {
  valkey: Valkey;
  now?: () => number;
  /** Chooses an index below the bound; random unless a test fixes it. */
  choose?: (bound: number) => number;
  /** Before every key, so tests can share one Valkey. */
  prefix?: string;
}

/**
 * Issues blind pairs and takes one answer for each, through Valkey, which every replica shares.
 * Valkey holds only what is short-lived: issued pairs, rounds and the limits, never a vote.
 */
export class ListeningPairs {
  private readonly valkey: Valkey;
  private readonly now: () => number;
  private readonly choose: (bound: number) => number;
  private readonly prefix: string;

  constructor(options: ListeningPairsOptions) {
    this.valkey = options.valkey;
    this.now = options.now ?? Date.now;
    this.choose = options.choose ?? ((bound) => randomInt(bound));
    this.prefix = `${options.prefix ?? ''}listening:`;
  }

  /**
   * The next pair of a round, or of a new one: two clips of one passage from different sources,
   * in random order, from a passage the round has not had while there is one.
   */
  async issue(
    pool: Pool,
    round: string | undefined,
    client: string,
  ): Promise<{ round: string; id: string; a: Clip; b: Clip; seconds: number }> {
    const current = round ?? id();
    const roundKey = `${this.prefix}round:${current}`;
    const heard = new Set(await this.valkey.smembers(roundKey));
    // A passage needs two sources to compare: a pool of the sampled trombone alone has none.
    const clipsOf = (passage: string) => pool.clips.filter((clip) => clip.passage === passage);
    const usable = pool.passages.filter(({ id: passage }) => clipsOf(passage).length >= 2);
    if (usable.length === 0) {
      throw new ListeningRefusal('unready', 'The listening test has nothing to compare yet.');
    }
    const fresh = usable.filter(({ id: passage }) => !heard.has(passage));
    const passage = this.pick(fresh.length > 0 ? fresh : usable);
    const [a, b] = this.twoOf(clipsOf(passage.id));
    const seconds = passage.end - passage.start;
    const pair = id();
    const issued: IssuedPair = {
      a,
      b,
      tune: passage.tune,
      issuedAt: this.now(),
      minimumMs: Math.max(0, seconds * 1000 - LISTENING_LIMITS.earlyMs),
    };
    const outcome = await this.valkey.eval(
      ISSUE,
      3,
      `${this.prefix}pairs-by:${client}`,
      roundKey,
      `${this.prefix}pair:${pair}`,
      String(this.now()),
      String(LISTENING_LIMITS.pairsPerMinute),
      pair,
      passage.id,
      String(LISTENING_LIMITS.keepMs),
      JSON.stringify(issued),
    );
    if (outcome === 'rate') {
      throw new ListeningRefusal('rate', 'Too many pairs asked for: wait a minute.');
    }
    return { round: current, id: pair, a, b, seconds };
  }

  /** Takes the answer to a pair, returning what it was, or refuses it. */
  async answer(pair: string, client: string): Promise<IssuedPair> {
    const [outcome, json] = (await this.valkey.eval(
      ANSWER,
      2,
      `${this.prefix}pair:${pair}`,
      `${this.prefix}votes-by:${client}`,
      String(this.now()),
      String(LISTENING_LIMITS.votesPerHour),
    )) as [string, string?];
    if (outcome === 'unknown') {
      throw new ListeningRefusal('unknown', 'No such pair, or it has been answered.');
    }
    if (outcome === 'early') {
      throw new ListeningRefusal('early', 'Listen to both clips before choosing.');
    }
    if (outcome === 'rate') throw new ListeningRefusal('rate', 'Too many votes: try again later.');
    return JSON.parse(json ?? '') as IssuedPair;
  }

  /**
   * Puts back a pair whose vote could not be counted, so it can be answered again, and gives the
   * client back the vote it took from their allowance.
   */
  async restore(pair: string, issued: IssuedPair, client: string): Promise<void> {
    await this.valkey
      .multi()
      .set(
        `${this.prefix}pair:${pair}`,
        JSON.stringify({ ...issued, minimumMs: 0 }),
        'PX',
        LISTENING_LIMITS.keepMs,
      )
      .decr(`${this.prefix}votes-by:${client}`)
      .exec();
  }

  private pick<T>(items: T[]): T {
    const item = items[this.choose(items.length)];
    if (item === undefined) throw new Error('Nothing to choose from');
    return item;
  }

  /** Two clips by different sources, in random order. */
  private twoOf(clips: Clip[]): [Clip, Clip] {
    const first = this.pick(clips);
    return [first, this.pick(clips.filter((clip) => clip.id !== first.id))];
  }
}
