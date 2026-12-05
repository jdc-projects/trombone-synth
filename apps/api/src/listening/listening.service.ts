import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  listeningSourceSchema,
  type ListeningResults,
  type MadeBy,
  type Pair,
  type PairRequest,
  type VoteRequest,
  type VoteResult,
} from '@trombone-synth/contracts';

import { Database } from '../database/database.ts';
import { ExpectedUnavailable } from '../observability/error-reporting.filter.ts';
import { DatabaseUnavailableError, VoteTotals } from '../database/vote-totals.ts';
import type { CurrentPool } from './current-pool.ts';
import { ListeningPairs, ListeningRefusal, type Clip } from './pairs.ts';
import { rank } from './ranking.ts';

export const CURRENT_POOL = Symbol('CURRENT_POOL');
export const LISTENING_PAIRS = Symbol('LISTENING_PAIRS');

/** The results are read from the database at most this often by each replica. */
export const RESULTS_MS = 30_000;

/**
 * The voice every clip plays in: the open trombone, as mutes are not compared. Totals are kept by
 * voice so a later test with mutes would not share a count.
 */
const VOICE = 'open';

const clipUrl = (id: string) => `/api/v1/listening/clips/${id}`;
const madeBy = ({ source, variant }: Clip): MadeBy => ({ source, variant });
/** What made a clip, as a total names it: the sampled trombone has no release. */
const maker = ({ source, release }: Clip) => ({ source, release: release ?? '' });

/** A refusal as the HTTP answer that explains it. */
async function refusing<T>(pending: Promise<T>): Promise<T> {
  try {
    return await pending;
  } catch (error) {
    if (!(error instanceof ListeningRefusal)) throw error;
    if (error.reason === 'unknown') throw new NotFoundException(error.message);
    if (error.reason === 'early') throw new UnprocessableEntityException(error.message);
    if (error.reason === 'unready') throw new ExpectedUnavailable(error.message);
    throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Voting stops for an outage already known and alerted on, such as the database during its
 * nightly backup: no need to report each request.
 */
const unavailable = () => new ExpectedUnavailable('Voting is unavailable just now.');

/**
 * The blind listening test: pairs to judge, votes counted as totals, and the standings. Until the
 * pool is built, and without Valkey or the database, voting stops and everything else carries on.
 */
@Injectable()
export class ListeningService {
  private readonly logger = new Logger('ListeningTest');
  /** Store failures already reported: a failed lookup is kept a while and shared by callers. */
  private readonly reported = new WeakSet<object>();
  private cached: { at: number; results: Promise<ListeningResults> } | undefined;

  constructor(
    @Inject(CURRENT_POOL) private readonly current: CurrentPool | null,
    @Inject(LISTENING_PAIRS) private readonly pairs: ListeningPairs | null,
    @Inject(VoteTotals) private readonly totals: VoteTotals,
    @Inject(Database) private readonly database: Database,
  ) {}

  async pair(request: PairRequest, client: string): Promise<Pair> {
    // A pair that could not be counted would waste the listener's time.
    if (!this.pairs || this.database.state() !== 'up') throw unavailable();
    const pool = await this.current?.pool().catch((error: unknown) => {
      this.logger.warn(`The listening pool could not be read: ${String(error)}`);
      throw this.storeFailed('The listening test cannot be reached just now.', error);
    });
    if (!pool) throw new ExpectedUnavailable('The listening test is not ready yet.');
    const { round, id, a, b, seconds } = await refusing(
      this.pairs.issue(pool, request.round, client),
    );
    return { round, id, a: clipUrl(a.id), b: clipUrl(b.id), seconds };
  }

  async vote({ pair, pick }: VoteRequest, client: string): Promise<VoteResult> {
    if (!this.pairs) throw unavailable();
    const issued = await refusing(this.pairs.answer(pair, client));
    const [winner, loser] = pick === 'a' ? [issued.a, issued.b] : [issued.b, issued.a];
    try {
      await this.totals.record({
        voice: VOICE,
        tune: issued.tune,
        winner: maker(winner),
        loser: maker(loser),
      });
    } catch (error) {
      if (!(error instanceof DatabaseUnavailableError)) throw error;
      // Not counted, so the listener can answer it again once the database is back. If it cannot
      // be put back the vote is lost, which is the failure to report.
      const restored = await this.pairs.restore(pair, issued, client).then(
        () => ({ ok: true as const }),
        (failure: unknown) => {
          this.logger.warn(`A vote not counted could not be put back: ${String(failure)}`);
          return { ok: false as const, failure };
        },
      );
      if (restored.ok) throw unavailable();
      throw new ServiceUnavailableException('Voting is unavailable just now.', {
        cause: new AggregateError([error, restored.failure], 'A vote was lost'),
      });
    }
    this.cached = undefined;
    return { a: madeBy(issued.a), b: madeBy(issued.b) };
  }

  async clip(id: string): Promise<Buffer> {
    const audio = await this.current?.clip(id).catch((error: unknown) => {
      this.logger.warn(`A listening clip could not be read: ${String(error)}`);
      throw this.storeFailed('The clips cannot be reached just now.', error);
    });
    if (!audio) throw new NotFoundException('No such clip');
    return audio;
  }

  /** A 503 for a store failure, reported with it as the cause the first time it is seen. */
  private storeFailed(message: string, cause: unknown): ServiceUnavailableException {
    const seen = typeof cause === 'object' && cause !== null;
    if (seen && this.reported.has(cause)) return new ExpectedUnavailable(message);
    if (seen) this.reported.add(cause);
    return new ServiceUnavailableException(message, { cause });
  }

  /** The standings, read again once they are `RESULTS_MS` old. */
  results(): Promise<ListeningResults> {
    if (!this.cached || Date.now() - this.cached.at >= RESULTS_MS) {
      const results = this.standings();
      this.cached = { at: Date.now(), results };
      // A failed read is not kept.
      results.catch(() => {
        if (this.cached?.results === results) this.cached = undefined;
      });
    }
    return this.cached.results;
  }

  private async standings(): Promise<ListeningResults> {
    const all = await this.totals.all().catch((error: unknown) => {
      throw error instanceof DatabaseUnavailableError ? unavailable() : error;
    });
    // Only sources the test compares; anything else is not this test's to rank.
    const known = (source: string) => listeningSourceSchema.safeParse(source).success;
    const totals = all.filter(
      ({ voice, winner, loser }) => voice === VOICE && known(winner.source) && known(loser.source),
    );
    // A release no longer deployed keeps its standing; only its variant is no longer known.
    const variants = new Map(
      (this.current?.sources ?? []).map(({ release, variant }) => [release, variant]),
    );
    const standings = rank(totals).map(({ source, release, ...standing }) => ({
      ...standing,
      source: listeningSourceSchema.parse(source),
      variant: variants.get(release) ?? null,
      release: release || null,
    }));
    return { votes: totals.reduce((sum, total) => sum + total.votes, 0), standings };
  }
}
