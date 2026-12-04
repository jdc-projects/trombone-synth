import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_VARIANT,
  manifestSchema,
  trainedVariantIdSchema,
  VARIANTS,
  VOICES,
  type TrainedVariantId,
  type VoiceId,
  type VoiceList,
  type VoiceManifest,
} from '@trombone-synth/contracts';

import { PROVISIONAL_MANIFESTS } from './provisional-manifests.ts';

export const MODELS_DIR = Symbol('MODELS_DIR');

interface Deployed {
  version: string;
  manifests: Partial<Record<VoiceId, VoiceManifest>>;
}

const key = (voice: VoiceId, variant: TrainedVariantId) => `${voice}/${variant}`;

/**
 * The deployed models, one folder for each variant of each as `npm run models` lays them out:
 * `run.json` names the release and the variant, `manifest.json` measures its voices. A model
 * without a manifest (the untrained fixture) converts with the provisional values. The second
 * seed is deployed, for the listening test, but the voice list never offers it.
 */
function deployed(folder: string): Map<string, Deployed> {
  const found = new Map<string, Deployed>();
  if (!existsSync(folder)) return found;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const release = entry.isDirectory() ? readRelease(path.join(folder, entry.name)) : undefined;
    const variant = trainedVariantIdSchema.safeParse(release?.variant ?? DEFAULT_VARIANT);
    if (!release || !variant.success) continue;
    for (const voice of VOICES.filter((candidate) => candidate.model === release.model)) {
      found.set(key(voice.id, variant.data), release.deployed);
    }
  }
  return found;
}

/** One model's release folder, or undefined if it holds none. */
function readRelease(
  folder: string,
): { model: string; variant?: string; deployed: Deployed } | undefined {
  const runFile = path.join(folder, 'run.json');
  if (!existsSync(runFile)) return undefined;
  // A release from before there were variants names none, and is the default.
  const run = JSON.parse(readFileSync(runFile, 'utf8')) as {
    releaseTag: string;
    model: string;
    variant?: string;
  };
  const manifestFile = path.join(folder, 'manifest.json');
  const voices = existsSync(manifestFile)
    ? manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8'))).voices
    : [];
  const manifests: Deployed['manifests'] = {};
  for (const voice of voices) manifests[voice.id] = voice;
  return {
    model: run.model,
    variant: run.variant,
    deployed: { version: run.releaseTag, manifests },
  };
}

@Injectable()
export class VoicesService {
  private readonly models: Map<string, Deployed>;

  constructor(@Inject(MODELS_DIR) folder: string) {
    this.models = deployed(folder);
  }

  list(): VoiceList {
    return {
      voices: VOICES.map((voice) => ({
        ...voice,
        modelVersion: this.modelVersion(voice.id),
        variants: VARIANTS.flatMap(({ id }) => {
          const modelVersion = this.modelVersion(voice.id, id);
          return modelVersion ? [{ id, modelVersion }] : [];
        }),
      })),
    };
  }

  /** The release that renders this voice in this variant, or null while it has none deployed. */
  modelVersion(id: VoiceId, variant: TrainedVariantId = DEFAULT_VARIANT): string | null {
    return this.models.get(key(id, variant))?.version ?? null;
  }

  /** Every deployed release, once each, the second seed's included. */
  deployedVersions(): string[] {
    return [...new Set([...this.models.values()].map(({ version }) => version))];
  }

  /**
   * What the conversion needs to know about the voice. Every variant learned from the same data,
   * so measured the same, but each release's own manifest is used all the same.
   */
  manifest(id: VoiceId, variant: TrainedVariantId = DEFAULT_VARIANT): VoiceManifest {
    return (
      this.models.get(key(id, variant))?.manifests[id] ??
      this.models.get(key(id, DEFAULT_VARIANT))?.manifests[id] ??
      PROVISIONAL_MANIFESTS[id]
    );
  }
}
