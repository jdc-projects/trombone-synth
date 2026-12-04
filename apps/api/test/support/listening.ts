import { CurrentPool } from '../../src/listening/current-pool.ts';
import type { MadeBy, Pool } from '../../src/listening/pool.ts';
import { pools } from './backends.ts';

const SOURCES: MadeBy[] = [
  { source: 'sampled', voice: null, variant: null, release: null },
  { source: 'professional', voice: 'professional', variant: 'default', release: 'model-pro-1' },
  { source: 'mine', voice: 'open', variant: 'default', release: 'model-mine-1' },
];

/**
 * A built pool of two passages of one tune, each from three sources, in the tests' RustFS, its
 * clips short so a test can wait them out.
 */
export async function fixturePool(seconds = 0.6): Promise<{ current: CurrentPool; pool: Pool }> {
  const store = pools();
  const key = 'f'.repeat(32);
  const pool: Pool = {
    key,
    builtAt: '2026-12-04T00:00:00.000Z',
    loudnessLufs: -20,
    passages: [],
    clips: [],
  };
  for (const passage of ['clockwork-1', 'clockwork-2']) {
    pool.passages.push({ id: passage, tune: 'clockwork', start: 0, end: seconds });
    for (const [index, made] of SOURCES.entries()) {
      const id = `${passage.slice(-1)}${String(index)}`.padStart(24, 'a');
      pool.clips.push({ id, passage, ...made });
      await store.putClip(key, id, Buffer.from(`fLaC clip ${id}`));
    }
  }
  await store.putPool(pool);
  return { current: new CurrentPool({ store, key, sources: SOURCES }), pool };
}
