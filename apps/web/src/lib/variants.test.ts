import { VARIANTS } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import { sizeOf, trainingOf, variantName, variantOf } from './variants';

describe('variants', () => {
  it('splits every variant into its size and training, and back', () => {
    for (const { id, size, training } of VARIANTS) {
      expect([sizeOf(id), trainingOf(id)]).toEqual([size, training]);
      expect(variantOf(size, training)).toBe(id);
    }
  });

  it('names every variant but the default', () => {
    expect(variantName('default')).toBeUndefined();
    expect(variantName('larger')).toBe('larger');
    expect(variantName('longer')).toBe('trained longer');
    expect(variantName('larger-longer')).toBe('larger, trained longer');
  });
});
