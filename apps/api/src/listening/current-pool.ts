import type { MadeBy, Pool } from './pool.ts';
import type { PoolStore } from './pool-store.ts';

/** While the pool is not built, the store is asked again at most this often. */
export const RECHECK_MS = 30_000;
/** After the store could not be reached, requests fail at once for this long. */
export const RETRY_MS = 5000;

interface CurrentPoolOptions {
  store: PoolStore;
  /** The deployed models' pool key, and every source in it. */
  key: string;
  sources: MadeBy[];
  now?: () => number;
}

/**
 * The listening test's pool for the models this replica serves, found by its key. The deploy
 * builds it after the API starts, so until it is there each look asks the store again, at most
 * every `RECHECK_MS`; once found it is kept, as a pool never changes.
 */
export class CurrentPool {
  readonly sources: MadeBy[];
  private readonly store: PoolStore;
  private readonly key: string;
  private readonly now: () => number;
  private found: Pool | undefined;
  private looked: { at: number; pending: Promise<Pool | undefined> } | undefined;

  constructor(options: CurrentPoolOptions) {
    this.store = options.store;
    this.key = options.key;
    this.sources = options.sources;
    this.now = options.now ?? Date.now;
  }

  /** The pool, or undefined while it is not built. */
  async pool(): Promise<Pool | undefined> {
    if (this.found) return this.found;
    if (!this.looked || this.now() - this.looked.at >= RECHECK_MS) {
      const pending = this.store.pool(this.key);
      this.looked = { at: this.now(), pending };
      // A failed look is kept only briefly, so an outage fails requests fast and ends soon.
      pending.catch(() => {
        if (this.looked?.pending === pending) this.looked.at = this.now() - RECHECK_MS + RETRY_MS;
      });
    }
    this.found = await this.looked.pending;
    return this.found;
  }

  /** A clip's FLAC, or undefined when the pool has no such clip. */
  async clip(id: string): Promise<Buffer | undefined> {
    const pool = await this.pool();
    if (!pool?.clips.some((clip) => clip.id === id)) return undefined;
    return this.store.clip(this.key, id);
  }
}
