import type { PrismaClient } from '../.generated/prisma/client.ts';
import { DatabaseUnavailableError, unavailableOrThrow } from './vote-totals.ts';

/**
 * Storage expires a render this many days after it was written; a record a day short of it, so a
 * render expiring between two syncs reads as not kept rather than kept.
 */
export const KEPT_DAYS = 89;
const DAY_MS = 86_400_000;

/** A render in storage, as its listing gives it. */
interface StoredRender {
  hash: string;
  storedAt: Date;
}

/**
 * Which renders storage keeps, recorded in Postgres so the app can say which melodies are rendered
 * without asking storage about each. Storage stays the truth: a render missing here is only not
 * offered as kept, and a recorded one is checked in storage before it is relied on.
 */
export class KeptRenders {
  private readonly now: () => number;

  constructor(
    private readonly prisma: PrismaClient | null,
    now?: () => number,
  ) {
    this.now = now ?? Date.now;
  }

  /** Whether there is a database to keep the record in. */
  get enabled(): boolean {
    return this.prisma !== null;
  }

  /** Records a render just kept in storage. */
  async record(modelTag: string, hash: string): Promise<void> {
    const prisma = this.available();
    const storedAt = new Date(this.now());
    await prisma.$executeRaw`
      INSERT INTO kept_renders (model_tag, hash, stored_at) VALUES (${modelTag}, ${hash}, ${storedAt})
      ON CONFLICT (model_tag, hash) DO UPDATE SET stored_at = EXCLUDED.stored_at`.catch(
      unavailableOrThrow,
    );
  }

  /** Those of `hashes` recorded as kept under the model tag, and not yet expired from storage. */
  async kept(modelTag: string, hashes: readonly string[]): Promise<Set<string>> {
    const prisma = this.available();
    if (hashes.length === 0) return new Set();
    const since = new Date(this.now() - KEPT_DAYS * DAY_MS);
    const rows = await prisma.keptRender
      .findMany({
        where: { modelTag, hash: { in: [...hashes] }, storedAt: { gt: since } },
        select: { hash: true },
      })
      .catch(unavailableOrThrow);
    return new Set(rows.map(({ hash }) => hash));
  }

  /**
   * Makes the record match storage: forgets every model tag not deployed, and for each deployed
   * one records what `listing` finds and forgets what it does not. A render recorded while the
   * listing is read is kept, as the listing may have missed it.
   */
  async sync(
    deployed: readonly string[],
    listing: (modelTag: string) => Promise<StoredRender[]>,
  ): Promise<void> {
    const prisma = this.available();
    await prisma.keptRender
      .deleteMany({ where: { modelTag: { notIn: [...deployed] } } })
      .catch(unavailableOrThrow);
    for (const modelTag of deployed) {
      const began = new Date(this.now());
      const stored = await listing(modelTag);
      const hashes = stored.map(({ hash }) => hash);
      await prisma
        .$transaction([
          ...stored.map(({ hash, storedAt }) =>
            prisma.keptRender.upsert({
              where: { modelTag_hash: { modelTag, hash } },
              create: { modelTag, hash, storedAt },
              update: { storedAt },
            }),
          ),
          prisma.keptRender.deleteMany({
            where: { modelTag, hash: { notIn: hashes }, storedAt: { lt: began } },
          }),
        ])
        .catch(unavailableOrThrow);
    }
  }

  private available(): PrismaClient {
    if (!this.prisma) throw new DatabaseUnavailableError();
    return this.prisma;
  }
}
