import { readFile } from 'node:fs/promises';

import type { InferenceRequest, RenderJob } from '@trombone-synth/contracts';
import { readMelodyFile } from '@trombone-synth/library';
import { midiFile, noteOff, noteOn, TICKS_PER_BEAT } from '@trombone-synth/performance/writing';
import { SoundBankLoader } from 'spessasynth_core';
import { beforeAll, describe, expect, it } from 'vitest';

import { PROVISIONAL_MANIFESTS } from '../voices/provisional-manifests.ts';
import { buildPool, type BuildOptions } from './build.ts';
import { decodeFlac, encodeFlac } from './flac.ts';
import { loudness, peak } from './loudness.ts';
import { poolKey, type MadeBy, type Pool, type PoolInputs } from './pool.ts';
import type { PoolStore } from './pool-store.ts';

const RATE = 48_000;
const SOURCES: MadeBy[] = [
  { source: 'sampled', voice: null, variant: null, release: null },
  { source: 'professional', voice: 'professional', variant: 'default', release: 'model-p-1' },
  { source: 'mine', voice: 'open', variant: 'longer', release: 'model-m-longer-1' },
];

let inputs: PoolInputs;
let bank: BuildOptions['bank'];
beforeAll(async () => {
  const soundBank = await readFile(
    new URL('../../../web/public/soundfonts/trombone.sf3', import.meta.url),
  );
  bank = SoundBankLoader.fromArrayBuffer(new Uint8Array(soundBank).buffer);
  inputs = {
    tunes: [{ id: 'legato-phrase', midi: await readMelodyFile('legato-phrase') }],
    sources: SOURCES,
    soundBank,
    renderer: 'worker@sha256:1',
    libraries: ['spessasynth_core@4'],
  };
});

/** A store in memory, which records what is pruned. */
function memoryStore() {
  const clips = new Map<string, Buffer>();
  const pools = new Map<string, Pool>();
  const pruned: string[] = [];
  const store: PoolStore = {
    pool: (key) => Promise.resolve(pools.get(key)),
    clip: (key, id) => Promise.resolve(clips.get(`${key}/${id}`)),
    putClip: (key, id, audio) => {
      clips.set(`${key}/${id}`, audio);
      return Promise.resolve();
    },
    putPool: (pool) => {
      pools.set(pool.key, pool);
      return Promise.resolve();
    },
    prune: (current) => {
      pruned.push(current);
      return Promise.resolve([]);
    },
  };
  return { store, clips, pools, pruned };
}

const done = (id: string): RenderJob => ({ id, status: 'completed', elapsedSeconds: 1 });

/** An endpoint that renders a tone, louder or quieter by release, after one poll. */
function renders(finish: (id: string) => RenderJob | undefined = done) {
  const started: { input: InferenceRequest; version: string; client: string | null }[] = [];
  const jobs: BuildOptions['jobs'] = {
    start: (input, version, client) => {
      started.push({ input, version, client });
      return Promise.resolve({ id: version, status: 'queued', elapsedSeconds: 0 });
    },
    status: (id) => Promise.resolve(finish(id)),
    audio: async (id) => {
      const amplitude = id.includes('longer') ? 0.9 : 0.05;
      const samples = Float32Array.from(
        { length: 8 * RATE },
        (_, index) => amplitude * Math.sin((2 * Math.PI * 220 * index) / RATE),
      );
      return encodeFlac({ samples, sampleRate: RATE });
    },
  };
  return { jobs, started };
}

const build = (overrides: Partial<BuildOptions> = {}) =>
  buildPool({
    inputs,
    bank,
    voices: { manifest: (voice) => PROVISIONAL_MANIFESTS[voice] },
    jobs: renders().jobs,
    store: memoryStore().store,
    log: () => undefined,
    pollMs: 1,
    ...overrides,
  });

// Each test synthesises and encodes real audio: under a second here, but several times that on a
// CI runner shared with other jobs. The timeout is there to catch a hang, not to time the work.
describe('buildPool', { timeout: 30_000 }, () => {
  it('cuts every passage from every source, under ids that say nothing of the source', async () => {
    const { store, pools, clips } = memoryStore();
    const { key, built } = await build({ store });
    const pool = pools.get(key);

    expect(built).toBe(true);
    expect(key).toBe(poolKey(inputs));
    expect(pool?.passages.map(({ id, tune, start }) => [id, tune, start])).toEqual([
      ['legato-phrase-1', 'legato-phrase', 0],
    ]);
    expect(pool?.passages[0]?.end).toBeGreaterThan(6);
    expect(pool?.clips.map(({ source, variant }) => [source, variant])).toEqual([
      ['sampled', null],
      ['professional', 'default'],
      ['mine', 'longer'],
    ]);
    const ids = pool?.clips.map(({ id }) => id) ?? [];
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(clips.size).toBe(3);
  });

  it('matches every clip’s loudness, below the ceiling', async () => {
    const { store, pools, clips } = memoryStore();
    const { key } = await build({ store });
    const pool = pools.get(key) as Pool;

    for (const { id } of pool.clips) {
      const audio = await decodeFlac(clips.get(`${key}/${id}`) as Buffer);
      expect(loudness(audio)).toBeCloseTo(pool.loudnessLufs, 1);
      expect(20 * Math.log10(peak(audio))).toBeLessThanOrEqual(-0.99);
    }
    // The loudest tone's peak sets the level: a sine's peak is 3 dB over its loudness, near enough.
    expect(pool.loudnessLufs).toBeLessThan(-3.5);
  });

  it('asks for renders as the app does, as the app’s own, so no client’s limit applies', async () => {
    const { jobs, started } = renders();
    await build({ jobs });

    expect(started.map(({ version, client, input }) => [version, client, input.variant])).toEqual([
      ['model-p-1', null, undefined],
      ['model-m-longer-1', null, 'longer'],
    ]);
    expect(started[0]?.input.f0Hz.length).toBeGreaterThan(0);
  });

  it('names each clip the same every time it is built, so a rebuild writes over the last', async () => {
    const first = memoryStore();
    const second = memoryStore();
    const { key } = await build({ store: first.store });
    await build({ store: second.store });

    expect(second.pools.get(key)?.clips).toEqual(first.pools.get(key)?.clips);
  });

  it('refuses a tune it can cut no passage from', async () => {
    // Two notes of 12 s each, at 120 beats a minute: each longer than any passage may be.
    const beats = (count: number) => count * TICKS_PER_BEAT;
    const midi = midiFile([
      [noteOn(0, 53), noteOff(beats(24), 53), noteOn(beats(24), 55), noteOff(beats(48), 55)],
    ]);
    const tunes = [{ id: 'held', midi }];

    await expect(build({ inputs: { ...inputs, tunes } })).rejects.toThrow('held has no passage');
  });

  it('does nothing when the pool is already built', async () => {
    const { store } = memoryStore();
    await build({ store });
    const { jobs, started } = renders();

    await expect(build({ store, jobs })).resolves.toMatchObject({ built: false });
    expect(started).toHaveLength(0);
  });

  it('prunes the older pools once it is built', async () => {
    const { store, pruned } = memoryStore();
    const { key } = await build({ store });

    expect(pruned).toEqual([key]);
  });

  it('fails, building nothing, when a render fails or is lost', async () => {
    for (const finish of [
      (id: string): RenderJob => ({ id, status: 'failed', elapsedSeconds: 1, error: 'GPU' }),
      () => undefined,
    ]) {
      const { store, pools } = memoryStore();
      await expect(build({ store, jobs: renders(finish).jobs })).rejects.toThrow('model-p-1');
      expect(pools.size).toBe(0);
    }
  });

  it('gives up on a render that never finishes', async () => {
    let time = 0;
    const running = (id: string): RenderJob => {
      time += 60_000;
      return { id, status: 'running', elapsedSeconds: 1 };
    };

    await expect(build({ jobs: renders(running).jobs, now: () => time })).rejects.toThrow(
      'did not finish',
    );
  });

  it('refuses a render without audio, or at another rate', async () => {
    const silent = renders().jobs;
    await expect(
      build({ jobs: { ...silent, audio: () => Promise.resolve(undefined) } }),
    ).rejects.toThrow('has no audio');
    await expect(
      build({
        jobs: {
          ...silent,
          audio: () => encodeFlac({ samples: new Float32Array(44_100), sampleRate: 44_100 }),
        },
      }),
    ).rejects.toThrow('48 kHz');
  });

  it('refuses a silent clip', async () => {
    const silent = renders().jobs;
    await expect(
      build({
        jobs: {
          ...silent,
          audio: () => encodeFlac({ samples: new Float32Array(8 * RATE), sampleRate: RATE }),
        },
      }),
    ).rejects.toThrow('silent from model-p-1');
  });
});
