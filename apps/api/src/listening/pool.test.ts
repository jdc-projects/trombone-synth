import type { TrainedVariant, VoiceId } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import { LISTENING_TUNES, listeningSources, poolInputs, poolKey, type PoolInputs } from './pool.ts';

/** Deployed models: each voice's variants named, the release `<voice>-<variant>`. */
const deployed = (variants: Partial<Record<VoiceId, TrainedVariant[]>>) => ({
  modelVersion: (voice: VoiceId, variant: TrainedVariant = 'default') =>
    variants[voice]?.includes(variant) ? `${voice}-${variant}` : null,
});

describe('listeningSources', () => {
  it('compares the sampled trombone with every deployed variant of both open voices', () => {
    const sources = listeningSources(
      deployed({
        professional: ['default', 'second-seed'],
        open: ['default', 'larger'],
        cup: ['default'],
        harmon: ['default'],
      }),
    );

    expect(sources).toEqual([
      { source: 'sampled', voice: null, variant: null, release: null },
      {
        source: 'professional',
        voice: 'professional',
        variant: 'default',
        release: 'professional-default',
      },
      {
        source: 'professional',
        voice: 'professional',
        variant: 'second-seed',
        release: 'professional-second-seed',
      },
      { source: 'mine', voice: 'open', variant: 'default', release: 'open-default' },
      { source: 'mine', voice: 'open', variant: 'larger', release: 'open-larger' },
    ]);
  });

  it('has only the sampled trombone before any model is deployed', () => {
    expect(listeningSources(deployed({}))).toHaveLength(1);
  });
});

describe('poolKey', () => {
  const inputs: PoolInputs = {
    tunes: [{ id: 'clockwork', midi: Uint8Array.of(1, 2, 3) }],
    sources: [{ source: 'sampled', voice: null, variant: null, release: null }],
    soundBank: Uint8Array.of(4, 5),
    renderer: 'worker@sha256:1',
  };

  it('is the same for the same inputs, and short', () => {
    expect(poolKey(inputs)).toBe(poolKey({ ...inputs }));
    expect(poolKey(inputs)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('changes with any input', () => {
    const changed: PoolInputs[] = [
      { ...inputs, tunes: [{ id: 'clockwork', midi: Uint8Array.of(1, 2, 4) }] },
      { ...inputs, tunes: [{ id: 'low-tide', midi: Uint8Array.of(1, 2, 3) }] },
      {
        ...inputs,
        sources: [
          ...inputs.sources,
          { source: 'mine', voice: 'open', variant: 'default', release: 'model-mine-2' },
        ],
      },
      { ...inputs, soundBank: Uint8Array.of(4, 6) },
      { ...inputs, renderer: 'worker@sha256:2' },
    ];

    expect(new Set([inputs, ...changed].map(poolKey)).size).toBe(changed.length + 1);
  });
});

describe('poolInputs', () => {
  it('reads the usual tunes, the web app’s sound bank and the worker image', async () => {
    const inputs = await poolInputs({ WORKER_IMAGE: 'worker@sha256:1' }, deployed({}));

    expect(inputs.tunes.map(({ id }) => id)).toEqual(LISTENING_TUNES);
    expect(inputs.tunes.every(({ midi }) => midi.length > 0)).toBe(true);
    expect(Buffer.from(inputs.soundBank.subarray(0, 4)).toString('latin1')).toBe('RIFF');
    expect(inputs.renderer).toBe('worker@sha256:1');
    expect(inputs.sources).toHaveLength(1);
  });

  it('takes the tunes and sound bank it is given', async () => {
    const soundBank = new URL('../../../web/public/soundfonts/trombone.sf3', import.meta.url);
    const inputs = await poolInputs(
      { LISTENING_TUNES: 'f-major-arpeggio', SOUND_BANK: soundBank.pathname },
      deployed({}),
    );

    expect(inputs.tunes.map(({ id }) => id)).toEqual(['f-major-arpeggio']);
    expect(inputs.renderer).toBe('');
  });
});
