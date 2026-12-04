import { describe, expect, it } from 'vitest';

import { CurrentPool, RECHECK_MS, RETRY_MS } from './current-pool.ts';
import type { Pool } from './pool.ts';
import type { PoolStore } from './pool-store.ts';

const built: Pool = {
  key: 'key',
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
};

/** A store that has the pool once `ready` is set, and counts how often it is asked. */
function store() {
  const state = { ready: false, fail: false, looks: 0, clips: [] as string[] };
  const fake: Pick<PoolStore, 'pool' | 'clip'> = {
    pool: (key) => {
      state.looks += 1;
      if (state.fail) return Promise.reject(new Error('unreachable'));
      return Promise.resolve(state.ready && key === 'key' ? built : undefined);
    },
    clip: (_, id) => {
      state.clips.push(id);
      return Promise.resolve(Buffer.from('fLaC'));
    },
  };
  return { state, store: fake as PoolStore };
}

function current() {
  const clock = { now: 0 };
  const { state, store: fake } = store();
  const pool = new CurrentPool({ store: fake, key: 'key', sources: [], now: () => clock.now });
  return { clock, state, pool };
}

describe('CurrentPool', () => {
  it('asks the store again only once a while has passed', async () => {
    const { clock, state, pool } = current();

    expect(await pool.pool()).toBeUndefined();
    state.ready = true;
    clock.now += RECHECK_MS - 1;
    expect(await pool.pool()).toBeUndefined();
    expect(state.looks).toBe(1);

    clock.now += 1;
    expect(await pool.pool()).toEqual(built);
  });

  it('keeps the pool once found', async () => {
    const { clock, state, pool } = current();
    state.ready = true;
    await pool.pool();
    state.ready = false;
    clock.now += RECHECK_MS;

    expect(await pool.pool()).toEqual(built);
    expect(state.looks).toBe(1);
  });

  it('fails fast for a moment after a look that failed, then asks again', async () => {
    const { clock, state, pool } = current();
    state.fail = true;
    await expect(pool.pool()).rejects.toThrow('unreachable');
    state.fail = false;
    state.ready = true;

    clock.now += RETRY_MS - 1;
    await expect(pool.pool()).rejects.toThrow('unreachable');
    expect(state.looks).toBe(1);
    clock.now += 1;
    expect(await pool.pool()).toEqual(built);
  });

  it('serves only the pool’s own clips, and none before it is built', async () => {
    const { clock, state, pool } = current();
    expect(await pool.clip('abc')).toBeUndefined();

    state.ready = true;
    clock.now += RECHECK_MS;
    expect(await pool.clip('abc')).toEqual(Buffer.from('fLaC'));
    expect(await pool.clip('other')).toBeUndefined();
    expect(state.clips).toEqual(['abc']);
  });
});
