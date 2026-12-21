import { describe, expect, it } from 'vitest';

import type { Pool } from '../src/listening/pool.ts';
import { pools } from './support/backends.ts';

const pool = (key: string): Pool => ({
  key,
  builtAt: '2026-12-04T00:00:00.000Z',
  loudnessLufs: -20,
  passages: [{ id: 'clockwork-1', tune: 'clockwork', start: 0, end: 9 }],
  clips: [
    {
      id: 'abc',
      passage: 'clockwork-1',
      source: 'sampled',
      voice: null,
      variant: null,
      release: null,
    },
  ],
});
const HOUR = 3_600_000;

describe('PoolStore', () => {
  it('has no pool and no clips until they are put, even before the bucket exists', async () => {
    const store = pools();

    expect(await store.pool('key-1')).toBeUndefined();
    expect(await store.clip('key-1', 'abc')).toBeUndefined();
  });

  it('keeps a pool’s clips and what made them', async () => {
    const store = pools();
    await store.putClip('key-1', 'abc', Buffer.from('fLaC audio'));
    await store.putPool(pool('key-1'));

    expect(await store.pool('key-1')).toEqual(pool('key-1'));
    expect((await store.clip('key-1', 'abc'))?.toString()).toBe('fLaC audio');
    expect(await store.clip('key-1', 'abd')).toBeUndefined();
    expect(await store.pool('key-2')).toBeUndefined();
  });

  // 3.3 s of waits, for storage's one-second timestamps, and a dozen requests to RustFS.
  it(
    'keeps the current pool and the one before it, and prunes the rest',
    { timeout: 20_000 },
    async () => {
      const store = pools();
      for (const key of ['oldest', 'older', 'current', 'partial']) {
        await store.putClip(key, 'abc', Buffer.from('fLaC audio'));
      }
      // Written in turn, so each pool is built after the one before.
      for (const key of ['oldest', 'older', 'current']) {
        await store.putPool(pool(key));
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }

      expect(await store.prune('current', HOUR)).toEqual(['oldest']);
      expect(await store.pool('older')).toBeDefined();
      expect(await store.clip('oldest', 'abc')).toBeUndefined();
      // Half built, and written to only just now: it may still be being built.
      expect(await store.clip('partial', 'abc')).toBeDefined();
    },
  );

  it('prunes a pool left half built once nothing has written to it for a while', async () => {
    const store = pools();
    await store.putClip('current', 'abc', Buffer.from('fLaC audio'));
    await store.putPool(pool('current'));
    await store.putClip('partial', 'abc', Buffer.from('fLaC audio'));

    expect(await store.prune('current', HOUR, Date.now() + 2 * HOUR)).toEqual(['partial']);
    expect(await store.pool('current')).toBeDefined();
  });
});
