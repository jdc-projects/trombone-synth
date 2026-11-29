import { VOICES, voiceManifestSchema } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import { VoicesService } from './voices.service.ts';

describe('VoicesService', () => {
  it('offers the professional voice and the three voices of my own model', () => {
    const { voices } = new VoicesService().list();

    expect(voices.map(({ id, model }) => [id, model])).toEqual([
      ['professional', 'professional'],
      ['open', 'mine'],
      ['cup', 'mine'],
      ['harmon', 'mine'],
    ]);
  });
});

describe('VoicesService manifests', () => {
  const service = new VoicesService();

  it.each(VOICES.map(({ id }) => id))('has a valid manifest for the %s voice', (id) => {
    const manifest = voiceManifestSchema.parse(service.manifest(id));

    expect(manifest.id).toBe(id);
  });
});
