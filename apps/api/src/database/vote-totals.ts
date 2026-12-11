import { Inject, Injectable } from '@nestjs/common';

import type { PrismaClient } from '../.generated/prisma/client.ts';
import { PRISMA } from './database.ts';

/** What made a clip: the source, and the model release, empty for a recording or the sampler. */
interface ClipMaker {
  source: string;
  release: string;
}

/** One vote: two clips of the same passage, and which was picked. */
export interface Vote {
  voice: string;
  tune: string;
  winner: ClipMaker;
  loser: ClipMaker;
}

interface VoteTotal extends Vote {
  votes: number;
}

export class DatabaseUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('The database is not available.', { cause });
  }
}

// Prisma's codes and its Postgres driver's kinds for a database that cannot be reached or answer in
// time. Anything else, such as a missing table, is a fault to report, not an outage.
const UNAVAILABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);
const UNAVAILABLE_KINDS = new Set([
  'DatabaseNotReachable',
  'ConnectionClosed',
  'SocketTimeout',
  'TooManyConnections',
]);

interface PrismaFailure {
  code?: unknown;
  meta?: { driverAdapterError?: { cause?: { kind?: unknown } } };
}

/** Whether the error says the database is out of reach, rather than that something is wrong. */
export function isUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, meta } = error as PrismaFailure;
  const kind = meta?.driverAdapterError?.cause?.kind;
  return (
    (typeof code === 'string' && UNAVAILABLE_CODES.has(code)) ||
    (typeof kind === 'string' && UNAVAILABLE_KINDS.has(kind))
  );
}

export function unavailableOrThrow(error: unknown): never {
  throw isUnavailable(error) ? new DatabaseUnavailableError(error) : error;
}

/**
 * The listening test's votes, kept only as totals: how often each clip was picked over each other
 * clip of the same passage. Nothing about a single vote or the person casting it is stored.
 */
@Injectable()
export class VoteTotals {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient | null) {}

  /** Counts a vote. One statement, so votes arriving together are all counted. */
  async record({ voice, tune, winner, loser }: Vote): Promise<void> {
    const prisma = this.available();
    await prisma.$executeRaw`
      INSERT INTO vote_totals
        (voice, tune, winner_source, winner_release, loser_source, loser_release, votes)
      VALUES (${voice}, ${tune}, ${winner.source}, ${winner.release}, ${loser.source}, ${loser.release}, 1)
      ON CONFLICT (voice, tune, winner_source, winner_release, loser_source, loser_release)
      DO UPDATE SET votes = vote_totals.votes + 1`.catch(unavailableOrThrow);
  }

  /** Every total, for ranking the sources. */
  async all(): Promise<VoteTotal[]> {
    const prisma = this.available();
    const rows = await prisma.voteTotal.findMany().catch(unavailableOrThrow);
    return rows.map((row) => ({
      voice: row.voice,
      tune: row.tune,
      winner: { source: row.winnerSource, release: row.winnerRelease },
      loser: { source: row.loserSource, release: row.loserRelease },
      votes: row.votes,
    }));
  }

  private available(): PrismaClient {
    if (!this.prisma) throw new DatabaseUnavailableError();
    return this.prisma;
  }
}
