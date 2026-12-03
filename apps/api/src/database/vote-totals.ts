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
      DO UPDATE SET votes = vote_totals.votes + 1`.catch((error: unknown) => {
      throw new DatabaseUnavailableError(error);
    });
  }

  /** Every total, for ranking the sources. */
  async all(): Promise<VoteTotal[]> {
    const prisma = this.available();
    const rows = await prisma.voteTotal.findMany().catch((error: unknown) => {
      throw new DatabaseUnavailableError(error);
    });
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
