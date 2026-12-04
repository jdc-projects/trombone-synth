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

  it('prunes the pools not kept once they are old enough, partly built ones too', async () => {
    const store = pools();
    for (const key of ['kept', 'old', 'partial']) {
      await store.putClip(key, 'abc', Buffer.from('fLaC audio'));
    }
    await store.putPool(pool('kept'));
    await store.putPool(pool('old'));

    // Just written, nothing is old enough yet.
    expect(await store.prune(['kept'], HOUR)).toEqual([]);
    const later = Date.now() + 2 * HOUR;
    expect((await store.prune(['kept'], HOUR, later)).toSorted()).toEqual(['old', 'partial']);

    expect(await store.pool('kept')).toBeDefined();
    expect(await store.pool('old')).toBeUndefined();
    expect(await store.clip('old', 'abc')).toBeUndefined();
    expect(await store.clip('partial', 'abc')).toBeUndefined();
  });
});
