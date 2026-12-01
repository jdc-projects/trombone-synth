import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { VOICES, voiceManifestSchema, type Manifest } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import { PROVISIONAL_MANIFESTS } from './provisional-manifests.ts';
import { VoicesService } from './voices.service.ts';

function models(releases: { model: string; tag: string; manifest?: Manifest }[]): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'models-'));
  for (const { model, tag, manifest } of releases) {
    mkdirSync(path.join(folder, model));
    writeFileSync(path.join(folder, model, 'run.json'), JSON.stringify({ releaseTag: tag, model }));
    if (manifest)
      writeFileSync(path.join(folder, model, 'manifest.json'), JSON.stringify(manifest));
  }
  return folder;
}

const measured = { ...PROVISIONAL_MANIFESTS.professional, lowestNote: 40, highestNote: 76 };
const MANIFEST: Manifest = {
  schemaVersion: 1,
  model: 'professional',
  sampleRate: 48_000,
  frameRate: 250,
  codeHash: 'c',
  configHash: 'f',
  dataHash: 'd',
  commit: 'a'.repeat(40),
  voices: [measured],
};

describe('VoicesService', () => {
  it('offers the professional voice and the three voices of my own model', () => {
    const { voices } = new VoicesService('/nowhere').list();

    expect(voices.map(({ id, model }) => [id, model])).toEqual([
      ['professional', 'professional'],
      ['open', 'mine'],
      ['cup', 'mine'],
      ['harmon', 'mine'],
    ]);
  });

  it('has no model version for a voice whose model is not deployed', () => {
    const service = new VoicesService('/nowhere');

    expect(service.list().voices.every(({ modelVersion }) => modelVersion === null)).toBe(true);
  });

  it('reports the deployed release and converts with its measured manifest', () => {
    const service = new VoicesService(
      models([{ model: 'professional', tag: 'model-professional-1', manifest: MANIFEST }]),
    );

    expect(service.modelVersion('professional')).toBe('model-professional-1');
    expect(service.modelVersion('open')).toBeNull();
    expect(service.manifest('professional').highestNote).toBe(76);
  });

  it('names each deployed release once, though a model has several voices', () => {
    const service = new VoicesService(
      models([
        { model: 'professional', tag: 'model-professional-1' },
        { model: 'mine', tag: 'model-mine-1' },
      ]),
    );

    expect(service.deployedVersions().toSorted()).toEqual(['model-mine-1', 'model-professional-1']);
    expect(new VoicesService('/nowhere').deployedVersions()).toEqual([]);
  });

  it('converts a deployed model without a manifest with the provisional values', () => {
    const service = new VoicesService(models([{ model: 'mine', tag: 'fixture' }]));

    expect(service.modelVersion('harmon')).toBe('fixture');
    expect(service.manifest('harmon')).toEqual(PROVISIONAL_MANIFESTS.harmon);
  });
});

describe('VoicesService manifests', () => {
  const service = new VoicesService('/nowhere');

  it.each(VOICES.map(({ id }) => id))('has a valid manifest for the %s voice', (id) => {
    const manifest = voiceManifestSchema.parse(service.manifest(id));

    expect(manifest.id).toBe(id);
  });
});
