import { describe, expect, it } from 'vitest';

import { manifestSchema, voiceManifestSchema, type VoiceManifest } from './manifest.ts';

const shape = { seconds: 0.05, progress: [0, 1] };
const voice: VoiceManifest = {
  id: 'open',
  lowestNote: 40,
  highestNote: 52,
  loudnessDb: { min: -40, max: -10 },
  silenceDb: -80,
  attack: shape,
  release: shape,
  transitions: { slurred: shape, tongued: { ...shape, gapSeconds: 0.03 } },
};

describe('voiceManifestSchema', () => {
  it('accepts a range of exactly an octave', () => {
    expect(voiceManifestSchema.parse(voice)).toEqual(voice);
  });

  it.each([
    ['a range under an octave', { highestNote: 51 }],
    ['silence as loud as the quietest note', { silenceDb: -40 }],
    ['an empty loudness range', { loudnessDb: { min: -10, max: -10 } }],
    ['a shape with one sample', { attack: { seconds: 0.05, progress: [1] } }],
  ])('refuses %s', (_, change) => {
    expect(voiceManifestSchema.safeParse({ ...voice, ...change }).success).toBe(false);
  });
});

describe('manifestSchema', () => {
  it('accepts a release manifest', () => {
    const manifest = {
      schemaVersion: 1,
      model: 'mine',
      sampleRate: 48_000,
      frameRate: 250,
      codeHash: 'a',
      configHash: 'b',
      dataHash: 'c',
      commit: '0'.repeat(40),
      voices: [voice],
    };

    expect(manifestSchema.parse(manifest)).toEqual(manifest);
  });
});
