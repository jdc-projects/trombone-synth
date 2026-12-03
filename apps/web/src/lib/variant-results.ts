/** One variant's row of the evaluation's variant study, as `evaluation.json` gives it. */
export interface VariantRow {
  variant: string;
  validation: { spectralDistanceDb: number | null };
  testTunes?: { spectralDistanceDb: number | null };
  midiSpectralDistanceDb: number | null;
}

/** A variant's single figures: spectral distance (dB) on each measure it was compared on. */
export function measures(row: VariantRow): Record<string, number | null> {
  return {
    Validation: row.validation.spectralDistanceDb,
    ...(row.testTunes ? { 'Test tunes': row.testTunes.spectralDistanceDb } : {}),
    'MIDI against my recordings': row.midiSpectralDistanceDb,
  };
}

/**
 * How far the second seed lands from the default on each measure: the noise between runs, or
 * undefined without both. A measure either lacks is null.
 */
export function noiseBetweenRuns(rows: VariantRow[]): Record<string, number | null> | undefined {
  const base = rows.find((row) => row.variant === 'default');
  const seed = rows.find((row) => row.variant === 'second-seed');
  if (!base || !seed) return undefined;
  const second = measures(seed);
  return Object.fromEntries(
    Object.entries(measures(base)).map(([name, first]) => {
      const other = second[name] ?? null;
      return [name, first === null || other === null ? null : Math.abs(first - other)];
    }),
  );
}
