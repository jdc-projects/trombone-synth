import { describe, expect, it } from 'vitest';

import { readAddress, writeAddress, type Address } from './address';

const read = (query: string) => readAddress(new URLSearchParams(query));
const DEFAULTS = {
  melody: undefined,
  source: 'pitch-reference',
  voice: 'open',
  variant: 'default',
};
const address = (change: Partial<Address>): Address => ({ ...DEFAULTS, ...change }) as Address;

describe('The address', () => {
  it('defaults to the sine wave, the open voice and the default variant', () => {
    expect(read('')).toEqual(DEFAULTS);
  });

  it('restores a melody, source, voice and variant', () => {
    expect(read('melody=ode-to-joy&source=mine&voice=harmon&variant=larger')).toEqual({
      melody: 'ode-to-joy',
      source: 'mine',
      voice: 'harmon',
      variant: 'larger',
    });
  });

  it('ignores a source, voice or variant it does not know', () => {
    expect(read('source=kazoo&voice=professional&variant=second-seed')).toMatchObject({
      source: 'pitch-reference',
      voice: 'open',
      variant: 'default',
    });
  });

  it('writes only what differs from the defaults, the voice only for my voices and the variant only for a model', () => {
    expect(writeAddress(address({}))).toBe('');
    expect(writeAddress(address({ melody: 'scale', source: 'professional', voice: 'cup' }))).toBe(
      '?melody=scale&source=professional',
    );
    expect(writeAddress(address({ melody: 'scale', source: 'mine', voice: 'cup' }))).toBe(
      '?melody=scale&source=mine&voice=cup',
    );
    expect(
      writeAddress(
        address({ melody: 'low-tide', source: 'recording', voice: 'harmon', variant: 'longer' }),
      ),
    ).toBe('?melody=low-tide&source=recording&voice=harmon');
    expect(writeAddress(address({ source: 'professional', variant: 'larger-longer' }))).toBe(
      '?source=professional&variant=larger-longer',
    );
  });

  it('reads back what it writes', () => {
    const chosen = address({
      melody: 'b-flat-major-scale',
      source: 'mine',
      voice: 'cup',
      variant: 'longer',
    });
    expect(read(writeAddress(chosen))).toEqual(chosen);
  });
});
