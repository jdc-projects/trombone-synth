import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import {
  trainedVariantSchema,
  voiceIdSchema,
  VOICES,
  type TrainedVariant,
} from '@trombone-synth/contracts';
import { readMelodyFile } from '@trombone-synth/library';
import { z } from 'zod';

import type { VoicesService } from '../voices/voices.service.ts';

/**
 * Raised whenever how a pool is made changes, so a deploy that changes it builds a new pool even
 * with the same models.
 */
const POOL_FORMAT = 1;

/** The library melodies the passages come from: slides, legato, a familiar tune and both test tunes. */
export const LISTENING_TUNES = [
  'slide-showcase',
  'legato-phrase',
  'ode-to-joy',
  'clockwork',
  'low-tide',
] as const;

/** The open voices compared: the professional model's and my own. Mutes have nothing to match. */
const COMPARED_VOICES = VOICES.filter(({ id }) => id === 'professional' || id === 'open');

const listeningSourceSchema = z.enum(['sampled', 'professional', 'mine']);

/** What made a clip: the sampled trombone, or a model in one voice and variant. */
const madeBySchema = z.object({
  source: listeningSourceSchema,
  voice: voiceIdSchema.nullable(),
  variant: trainedVariantSchema.nullable(),
  /** The model release, or null for the sampled trombone. */
  release: z.string().nullable(),
});
export type MadeBy = z.infer<typeof madeBySchema>;

export const poolSchema = z.object({
  key: z.string(),
  builtAt: z.string(),
  /** The loudness every clip was matched to. */
  loudnessLufs: z.number(),
  passages: z.array(
    z.object({ id: z.string(), tune: z.string(), start: z.number(), end: z.number() }),
  ),
  /** Each clip's id is opaque: nothing in it says what made it. */
  clips: z.array(madeBySchema.extend({ id: z.string(), passage: z.string() })),
});
export type Pool = z.infer<typeof poolSchema>;

/** Every source a passage is heard from, given the models deployed. */
export function listeningSources(voices: Pick<VoicesService, 'modelVersion'>): MadeBy[] {
  const models = COMPARED_VOICES.flatMap(({ id: voice, model }) =>
    trainedVariantSchema.options.flatMap((variant: TrainedVariant): MadeBy[] => {
      const release = voices.modelVersion(voice, variant);
      return release ? [{ source: model, voice, variant, release }] : [];
    }),
  );
  return [{ source: 'sampled', voice: null, variant: null, release: null }, ...models];
}

const digest = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export interface PoolInputs {
  tunes: { id: string; midi: Uint8Array }[];
  sources: MadeBy[];
  /** The sampled trombone's sound bank. */
  soundBank: Uint8Array;
  /** The worker image, by digest: inference can change without a new model. */
  renderer: string;
  /** The synthesizer and codec, by version: either can change how a clip sounds. */
  libraries: string[];
}

/**
 * Names a pool by everything that makes it, so the API and the job that builds it agree on which
 * pool belongs to the deployed models without telling each other.
 */
export function poolKey({ tunes, sources, soundBank, renderer, libraries }: PoolInputs): string {
  return digest(
    JSON.stringify({
      format: POOL_FORMAT,
      tunes: tunes.map(({ id, midi }) => [id, digest(midi)]),
      sources: sources.map(({ source, variant, release }) => [source, variant, release]),
      soundBank: digest(soundBank),
      renderer,
      libraries,
    }),
  ).slice(0, 32);
}

type Environment = Record<string, string | undefined>;
const require = createRequire(import.meta.url);
const version = (manifest: unknown) => (manifest as { version: string }).version;

/**
 * The pool's inputs as deployed: the tunes (`LISTENING_TUNES`, comma-separated, or the usual
 * ones), the sound bank (`SOUND_BANK`, or the web app's), the worker image (`WORKER_IMAGE`), the
 * libraries that render and encode, and the sources the deployed models give.
 */
export async function poolInputs(
  env: Environment,
  voices: Pick<VoicesService, 'modelVersion'>,
): Promise<PoolInputs> {
  const listed = (env['LISTENING_TUNES'] ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const ids = listed.length > 0 ? listed : LISTENING_TUNES;
  return {
    tunes: await Promise.all(ids.map(async (id) => ({ id, midi: await readMelodyFile(id) }))),
    sources: listeningSources(voices),
    soundBank: await readFile(
      env['SOUND_BANK'] ?? path.resolve('../web/public/soundfonts/trombone.sf3'),
    ),
    renderer: env['WORKER_IMAGE'] ?? '',
    libraries: [
      `spessasynth_core@${version(require('spessasynth_core/package.json'))}`,
      `libflacjs@${version(require('libflacjs/package.json'))}`,
    ],
  };
}
