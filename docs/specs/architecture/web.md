# Web app

Next.js (App Router, React Compiler, standalone output). Titled "Trombone Synth". It calls only
same-origin `/api/v1` paths, so one build works in every environment.

## Screen

A single page:

1. **Melody**: library list (default) or a MIDI file of the user's own. The file is checked in the
   browser against the [upload limits](api.md#limits-and-protection) and played by the browser
   sources from there; it reaches the API only when a model source needs its curves.
2. **Source**: pitch reference, sampled trombone, professional model, or my model with a voice
   choice. See [product](../product/overview.md#using-the-app).
3. **Result**: play, download, notes-moved notice, curves chart, and for test tunes the real
   recording. The chart ([Recharts](../../decisions/0015-curves-chart.md)) draws pitch and loudness
   over time; a table of the values every 0.1 s is its text alternative.

## Browser sources

| Source           | Implementation                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pitch reference  | Web Audio sine, frequency `440 × 2^((note − 69) / 12)` Hz, following pitch bend; steps between legato notes; silent in rests                                              |
| Sampled trombone | A General MIDI soundfont trombone rendered by `spessasynth_core`, following pitch bend and attacking every note afresh ([0014](../../decisions/0014-sampled-trombone.md)) |

Both use the same MIDI parsing and one-note-at-a-time rules as the model sources
([conversion](performance-conversion.md)), and both can be downloaded as audio
(offline rendering to 48 kHz WAV).

## Waiting

While a model render is pending the UI shows its stage (queued, starting a cold worker, rendering),
elapsed time and why a cold start takes longer. Failures say what happened and offer a retry.

## Quality

- WCAG 2.2 AA, including keyboard operation and a text alternative for the curves chart.
- Server state through TanStack Query.
- Errors reported to Sentry ([observability](../operations/observability.md)).
- Profile rendering with React DevTools against a profiling build when interaction feels slow.
