import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  DEFAULT_VARIANT,
  type RenderJob,
  type TrainedVariant,
  type VoiceId,
} from '@trombone-synth/contracts';
import { traced } from '@trombone-synth/observability';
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
/** A pool left half built is deleted once nothing has written to it for this long. */
const STALE_MS = 24 * 3_600_000;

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

/**
 * A clip's id: a hash, which says nothing of its source to a listener, and is the same each time the
 * pool is built, so a build that is run again writes over what an earlier attempt left.
 */
const clipId = (key: string, passage: string, { source, variant, release }: MadeBy) =>
  createHash('sha256')
    .update(JSON.stringify([key, passage, source, variant, release]))
    .digest('hex')
    .slice(0, 24);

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
  // A trace of its own, linked to the build's: its polls, every 2 s, would swell the build's.
  return traced(
    'render',
    async () => {
      const { f0Hz, loudnessDb } = perform(melody, voices.manifest(voice, variant));
      const chosen = variant === DEFAULT_VARIANT ? {} : { variant };
      const input = { version: 1 as const, voice, ...chosen, f0Hz, loudnessDb };
      const job = await completed(options, await jobs.start(input, release, null), release);
      const flac = await jobs.audio(job.id);
      if (!flac) throw new Error(`${release}'s render has no audio`);
      const audio = await decodeFlac(flac);
      if (audio.sampleRate !== SAMPLE_RATE) throw new Error(`${release} is not at 48 kHz`);
      return audio;
    },
    { own: true },
  );
}

interface Cut {
  id: string;
  audio: Audio;
  lufs: number;
}

/** A passage as one source played it, measured; a silent one means a broken render. */
function cutClip(key: string, passage: string, made: MadeBy, audio: Audio): Cut {
  const lufs = loudness(audio);
  if (!Number.isFinite(lufs)) {
    throw new Error(`${passage} is silent from ${made.release ?? 'the sampled trombone'}`);
  }
  return { id: clipId(key, passage, made), audio, lufs };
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

  const pool: Pool = { key, builtAt: '', loudnessLufs: 0, passages: [], clips: [] };
  const cuts: Cut[] = [];
  for (const tune of tunes) {
    const melody = parseMelody(tune.midi);
    const found = passages(melody);
    if (found.length === 0) throw new Error(`${tune.id} has no passage to cut`);
    const renders = await inTurn(sources, AT_ONCE, (made) =>
      isModel(made)
        ? modelRender(options, made, melody)
        : renderSampled(melody, bank).then((samples) => ({ samples, sampleRate: SAMPLE_RATE })),
    );
    for (const [index, passage] of found.entries()) {
      const id = `${tune.id}-${String(index + 1)}`;
      pool.passages.push({ id, tune: tune.id, ...passage });
      for (const [at, made] of sources.entries()) {
        const clip = cutClip(key, id, made, cut(renders[at] as Audio, passage));
        pool.clips.push({ id: clip.id, passage: id, ...made });
        cuts.push(clip);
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
  const pruned = await store.prune(key, STALE_MS, now());
  if (pruned.length > 0) log(`Deleted older pools ${pruned.join(', ')}`);
  return { key, built: true };
}
