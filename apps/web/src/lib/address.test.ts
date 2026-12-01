import { describe, expect, it } from 'vitest';

import { readAddress, writeAddress } from './address';

const read = (query: string) => readAddress(new URLSearchParams(query));

describe('The address', () => {
  it('defaults to the sine wave and the open voice', () => {
    expect(read('')).toEqual({ melody: undefined, source: 'pitch-reference', voice: 'open' });
  });

  it('restores a melody, source and voice', () => {
    expect(read('melody=ode-to-joy&source=mine&voice=harmon')).toEqual({
      melody: 'ode-to-joy',
      source: 'mine',
      voice: 'harmon',
    });
  });

  it('ignores a source or voice it does not know', () => {
    expect(read('source=kazoo&voice=professional')).toMatchObject({
      source: 'pitch-reference',
      voice: 'open',
    });
  });

  it('writes only what differs from the defaults, and the voice only for my voices', () => {
    expect(writeAddress({ melody: undefined, source: 'pitch-reference', voice: 'open' })).toBe('');
    expect(writeAddress({ melody: 'scale', source: 'professional', voice: 'cup' })).toBe(
      '?melody=scale&source=professional',
    );
    expect(writeAddress({ melody: 'scale', source: 'mine', voice: 'cup' })).toBe(
      '?melody=scale&source=mine&voice=cup',
    );
    expect(writeAddress({ melody: 'low-tide', source: 'recording', voice: 'harmon' })).toBe(
      '?melody=low-tide&source=recording&voice=harmon',
    );
  });

  it('reads back what it writes', () => {
    const address = { melody: 'b-flat-major-scale', source: 'mine', voice: 'cup' } as const;
    expect(read(writeAddress(address))).toEqual(address);
  });
});
