import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { Inject, Injectable } from '@nestjs/common';
import {
  manifestSchema,
  VOICES,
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

/**
 * The deployed models, one folder each as `npm run models` lays them out: `run.json` names the
 * release, `manifest.json` measures its voices. A model without a manifest (the untrained fixture)
 * converts with the provisional values.
 */
function deployed(folder: string): Map<VoiceId, Deployed> {
  const found = new Map<VoiceId, Deployed>();
  if (!existsSync(folder)) return found;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const release = entry.isDirectory() ? readRelease(path.join(folder, entry.name)) : undefined;
    if (!release) continue;
    for (const voice of VOICES.filter((candidate) => candidate.model === release.model)) {
      found.set(voice.id, release.deployed);
    }
  }
  return found;
}

/** One model's release folder, or undefined if it holds none. */
function readRelease(folder: string): { model: string; deployed: Deployed } | undefined {
  const runFile = path.join(folder, 'run.json');
  if (!existsSync(runFile)) return undefined;
  const run = JSON.parse(readFileSync(runFile, 'utf8')) as { releaseTag: string; model: string };
  const manifestFile = path.join(folder, 'manifest.json');
  const voices = existsSync(manifestFile)
    ? manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8'))).voices
    : [];
  const manifests: Deployed['manifests'] = {};
  for (const voice of voices) manifests[voice.id] = voice;
  return { model: run.model, deployed: { version: run.releaseTag, manifests } };
}

@Injectable()
export class VoicesService {
  private readonly models: Map<VoiceId, Deployed>;

  constructor(@Inject(MODELS_DIR) folder: string) {
    this.models = deployed(folder);
  }

  list(): VoiceList {
    return {
      voices: VOICES.map((voice) => ({ ...voice, modelVersion: this.modelVersion(voice.id) })),
    };
  }

  /** The release that renders this voice, or null while it has no deployed model. */
  modelVersion(id: VoiceId): string | null {
    return this.models.get(id)?.version ?? null;
  }

  /** Every deployed release, once each. */
  deployedVersions(): string[] {
    return [...new Set([...this.models.values()].map(({ version }) => version))];
  }

  manifest(id: VoiceId): VoiceManifest {
    return this.models.get(id)?.manifests[id] ?? PROVISIONAL_MANIFESTS[id];
  }
}
