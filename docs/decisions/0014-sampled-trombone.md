# 0014: Sampled trombone

**State:** decided

## Context

The sampled trombone is the baseline the models must beat, so it must follow pitch bend through a
sounding note (slides of up to six semitones) and render offline for download and evaluation, in
the browser and in Node. Its sound bank's licence must allow redistribution. Checked November 2026.

## Decision

`spessasynth_core` renders the melody, after the shared parsing and one-note-at-a-time rules, as
samples in JavaScript: the same code plays, downloads and runs in tests. Every note is attacked
afresh, legato or not, as a sampled instrument plays MIDI. The sound bank is the General MIDI
trombone extracted from FluidR3Mono 2.305 (MIT) by `apps/web/scripts/extract-trombone.ts`, from a
MuseScore commit pinned with its checksum, and served by the web app with its compressed samples.
MuseScore later replaced that file with MS_General 0.1, whose licence its authors say may change,
so the pin stays on 2.305.

## Options

| Option                        | Pros                                                                                                                                      | Cons                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `spessasynth_core`            | Full SoundFont synthesizer with pitch wheel and RPN; renders samples anywhere; Apache-2.0; actively released (about 56k weekly downloads) | Larger than a sample player; decodes compressed samples with WebAssembly                   |
| `smplr`                       | Popular (about 55k weekly downloads); simple API; offline rendering                                                                       | Detune is fixed when a note starts (1.2.1), so a sounding note cannot bend                 |
| `js-synthesizer` (FluidSynth) | FluidSynth's sound                                                                                                                        | Little used (about 2k weekly downloads); large WebAssembly build                           |
| `spessasynth_lib`             | Same engine in an AudioWorklet                                                                                                            | Worklet setup, and offline rendering through it is unreliable in Chromium by its own notes |

| Sound bank     | Licence                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------- |
| FluidR3Mono    | MIT (2.305), licence file kept verbatim in `apps/web/public/soundfonts/LICENCE-trombone.txt` |
| GeneralUser GS | Free use, but its author cannot confirm where every sample came from                         |
| MusyngKite     | CC BY-SA 3.0, whose share-alike terms would reach renders and the evaluation                 |
