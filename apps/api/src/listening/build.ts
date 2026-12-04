import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  DEFAULT_VARIANT,
  type RenderJob,
  type TrainedVariant,
  type VoiceId,
} from '@trombone-synth/contracts';
import { parseMelody, perform, type Melody } from '@trombone-synth/performance';
import { renderSampled, SAMPLE_RATE } from '@trombone-synth/performance/sampled';
import type { BasicSoundBank } from 'spessasynth_core';

import type { RenderJobs } from '../renders/render-jobs.ts';
import type { VoicesService } from '../voices/voices.service.ts';
import { decodeFlac, encodeFlac, type Audio } from './flac.ts';
import { loudness, peak } from './loudness.ts';
import { cut, passages } from './passages.ts';
import { poolKey, type MadeBy, type Pool, type PoolInputs } from './pool.ts';
import type { PoolStore } from './pool-store.ts';

/** The loudness clips are matched to, unless one would then clip, when all go quieter. */
const TARGET_LUFS = -20;
/** The highest a clip's peak may reach after matching, in dBFS. */
const CEILING_DB = -1;
/** Renders asked for at once: the endpoint has two workers at most. */
const AT_ONCE = 4;
/** A render that has not finished in this long never will: the endpoint gives up sooner. */
const RENDER_MS = 15 * 60_000;
/** An older pool is kept this long after a new one, for API replicas still serving it. */
const GRACE_MS = 24 * 3_600_000;

export interface BuildOptions {
  /** What the pool is made from, which names it. */
  inputs: PoolInputs;
  /** The sampled trombone's sound bank, loaded from `inputs.soundBank`. */
  bank: BasicSoundBank;
  voices: Pick<VoicesService, 'manifest'>;
  jobs: Pick<RenderJobs, 'start' | 'status' | 'audio'>;
  store: PoolStore;
  log: (message: string) => void;
  pollMs?: number;
  now?: () => number;
}

const decibels = (ratio: number) => 20 * Math.log10(ratio);

/** Runs `work` on every item, `limit` at a time, in order. */
async function inTurn<T, R>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let index = next; index < items.length; index = next) {
      next += 1;
      results[index] = await work(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

type ModelSource = MadeBy & { voice: VoiceId; variant: TrainedVariant; release: string };

const isModel = (made: MadeBy): made is ModelSource =>
  made.voice !== null && made.variant !== null && made.release !== null;

/** The job once it has completed: it fails if the render fails, is lost or never finishes. */
async function completed(
  { jobs, pollMs = 2000, now = Date.now }: BuildOptions,
  started: RenderJob,
  release: string,
): Promise<RenderJob> {
  const deadline = now() + RENDER_MS;
  let job: RenderJob | undefined = started;
  while (job.status !== 'completed') {
    if (job.status === 'failed') throw new Error(`${release} failed: ${job.error ?? ''}`);
    if (now() > deadline) throw new Error(`${release} did not finish`);
    await sleep(pollMs);
    job = await jobs.status(job.id);
    if (!job) throw new Error(`${release}'s render was lost`);
  }
  return job;
}

/** A model's render of the whole melody, asked for as the app asks, so kept renders are shared. */
async function modelRender(
  options: BuildOptions,
  { voice, variant, release }: ModelSource,
  melody: Melody,
): Promise<Audio> {
  const { jobs, voices } = options;
  const { f0Hz, loudnessDb } = perform(melody, voices.manifest(voice, variant));
  const chosen = variant === DEFAULT_VARIANT ? {} : { variant };
  const input = { version: 1 as const, voice, ...chosen, f0Hz, loudnessDb };
  const job = await completed(options, await jobs.start(input, release, null), release);
  const flac = await jobs.audio(job.id);
  if (!flac) throw new Error(`${release}'s render has no audio`);
  const audio = await decodeFlac(flac);
  if (audio.sampleRate !== SAMPLE_RATE) throw new Error(`${release} is not at 48 kHz`);
  return audio;
}

/**
 * The listening test's pool for the deployed models: every passage of every tune from every
 * source, cut at the same times, matched in loudness and stored under opaque ids. Nothing is done
 * when the pool is already there, and kept renders are not rendered again, so running it twice
 * costs nothing. Returns the pool's key.
 */
export async function buildPool(options: BuildOptions): Promise<{ key: string; built: boolean }> {
  const { inputs, bank, store, log } = options;
  const { tunes, sources } = inputs;
  const now = options.now ?? Date.now;
  const key = poolKey(inputs);
  if (await store.pool(key)) {
    log(`Pool ${key} is already built`);
    return { key, built: false };
  }

  const render = (made: MadeBy, melody: Melody): Promise<Audio> =>
    isModel(made)
      ? modelRender(options, made, melody)
      : renderSampled(melody, bank).then((samples) => ({ samples, sampleRate: SAMPLE_RATE }));

  const pool: Pool = { key, builtAt: '', loudnessLufs: 0, passages: [], clips: [] };
  const cuts: { id: string; audio: Audio; lufs: number }[] = [];
  for (const tune of tunes) {
    const melody = parseMelody(tune.midi);
    const renders = await inTurn(sources, AT_ONCE, (made) => render(made, melody));
    for (const [index, passage] of passages(melody).entries()) {
      const id = `${tune.id}-${String(index + 1)}`;
      pool.passages.push({ id, tune: tune.id, ...passage });
      for (const [at, made] of sources.entries()) {
        const clip = { id: randomBytes(12).toString('hex'), passage: id, ...made };
        const audio = cut(renders[at] as Audio, passage);
        const lufs = loudness(audio);
        if (!Number.isFinite(lufs))
          throw new Error(`${id} is silent from ${made.release ?? 'the sampled trombone'}`);
        pool.clips.push(clip);
        cuts.push({ id: clip.id, audio, lufs });
      }
    }
    log(`Rendered ${tune.id} from ${String(sources.length)} sources`);
  }

  // One loudness for every clip: the target, or lower if a clip's peak would pass the ceiling.
  const headroom = cuts.map(({ audio, lufs }) => lufs - decibels(peak(audio)) + CEILING_DB);
  pool.loudnessLufs = Math.min(TARGET_LUFS, ...headroom);
  await inTurn(cuts, AT_ONCE, async ({ id, audio, lufs }) => {
    const gain = 10 ** ((pool.loudnessLufs - lufs) / 20);
    const samples = audio.samples.map((sample) => sample * gain);
    await store.putClip(key, id, await encodeFlac({ samples, sampleRate: audio.sampleRate }));
  });

  pool.builtAt = new Date(now()).toISOString();
  await store.putPool(pool);
  log(
    `Built pool ${key}: ${String(pool.clips.length)} clips at ${pool.loudnessLufs.toFixed(1)} LUFS`,
  );
  const pruned = await store.prune([key], GRACE_MS, now());
  if (pruned.length > 0) log(`Deleted older pools ${pruned.join(', ')}`);
  return { key, built: true };
}
