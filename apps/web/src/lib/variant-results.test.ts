import { describe, expect, it } from 'vitest';

import { measures, noiseBetweenRuns, type VariantRow } from './variant-results';

const row = (variant: string, validation: number | null, midi: number | null, tunes?: number) => ({
  variant,
  validation: { spectralDistanceDb: validation },
  ...(tunes === undefined ? {} : { testTunes: { spectralDistanceDb: tunes } }),
  midiSpectralDistanceDb: midi,
});

describe('variant results', () => {
  it('lists the test tunes only for a model that has them', () => {
    expect(measures(row('default', 6.5, 14))).toEqual({
      Validation: 6.5,
      'MIDI against my recordings': 14,
    });
    expect(Object.keys(measures(row('default', 4.5, 9.4, 6)))).toEqual([
      'Validation',
      'Test tunes',
      'MIDI against my recordings',
    ]);
  });

  it('measures the noise between runs as the second seed’s gap from the default', () => {
    const rows: VariantRow[] = [
      row('default', 6.5, 14),
      row('larger', 7.3, 15),
      row('second-seed', 6.25, null),
    ];

    expect(noiseBetweenRuns(rows)).toEqual({
      Validation: 0.25,
      'MIDI against my recordings': null,
    });
  });

  it('has no noise without a second seed', () => {
    expect(noiseBetweenRuns([row('default', 6.5, 14)])).toBeUndefined();
  });
});
