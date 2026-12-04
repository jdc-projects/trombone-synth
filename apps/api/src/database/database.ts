import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../.generated/prisma/client.ts';

export const PRISMA = Symbol('PRISMA');

type Environment = Record<string, string | undefined>;

/** How long a connection or a query may take before the database counts as unavailable. */
const TIMEOUT_MS = 2000;

/**
 * The listening test's Postgres at `DATABASE_URL`; null without one. While it is unreachable a
 * query fails within a couple of seconds, so voting can say so and nothing else waits on it.
 */
export function prismaFrom(env: Environment): PrismaClient | null {
  const url = env['DATABASE_URL'];
  if (!url) return null;
  const adapter = new PrismaPg({
    connectionString: url,
    connectionTimeoutMillis: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS,
    max: 5,
  });
  return new PrismaClient({ adapter });
}

type DatabaseState = 'up' | 'down' | 'none';

/** How long a reading of the database's state stands before the next request takes another. */
const STATE_MS = 5000;

/**
 * Whether the database answers, and closing it when the API stops. The state is read in the
 * background, so a health probe never waits on an unreachable database.
 */
@Injectable()
export class Database implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Database');
  private current: DatabaseState;
  private takenAt = -Infinity;
  private reading: Promise<void> | undefined;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient | null) {
    this.current = prisma ? 'down' : 'none';
  }

  onApplicationBootstrap(): void {
    void this.refresh();
  }

  /** The latest reading: `none` without a database, `down` until it first answers. */
  state(): DatabaseState {
    if (Date.now() - this.takenAt >= STATE_MS) void this.refresh();
    return this.current;
  }

  /** Reads the state again, unless a reading is already under way; one log line per change. */
  refresh(): Promise<void> {
    const prisma = this.prisma;
    if (!prisma) return Promise.resolve();
    this.reading ??= prisma.$queryRaw`SELECT 1`
      .then(
        () => true,
        (error: unknown) => {
          if (this.current === 'up' || this.takenAt === -Infinity)
            this.logger.warn(`The database is unreachable: ${String(error)}`);
          return false;
        },
      )
      .then((up) => {
        if (up && this.current === 'down' && this.takenAt > -Infinity) {
          this.logger.log('The database is reachable again');
        }
        this.current = up ? 'up' : 'down';
        this.takenAt = Date.now();
        this.reading = undefined;
      });
    return this.reading;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.prisma?.$disconnect().catch(() => undefined);
  }
}
