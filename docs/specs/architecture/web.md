# Web app

Next.js (App Router, React Compiler, standalone output). Titled "Trombone Synth". It calls only
same-origin `/api/v1` paths, so one build works in every environment.

## Blind test

`/blind-test` plays the [listening test](listening-test.md): a round of 10 pairs. Each pair is
two clips, A and B, in the browser's own audio players, one playing at a time; the listener picks
"A sounds more real" or "B sounds more real", which they can do once both have been played. The
page then says which they picked and what made each clip, and offers the next pair, or at the end
of a round another round and the results. A refusal (not ready, too soon, too many) is shown in
the API's words; one too soon, over the limit or while the database is down keeps the pair, any
other (the pair already answered or expired) moves on to a new one, as does a clip that cannot be
loaded. Choosing opens once both clips have been played and they could have been heard through. A
line says only totals are kept.

`/blind-test/results` shows each source's chance of being picked over the sampled trombone, its
95 % range and its head-to-head record, read every 30 seconds; a failed read keeps the last
results on show. It has no audio, clip or clip id.

## Screen

The studio's page, styled with Tailwind CSS and built from React Aria Components
([0018](../../decisions/0018-web-interface.md)), in light and dark. A header links to the
blind test, a "How it works" page and the source code. That page explains the pipeline, the two models and
what the professional model's data means for its sound, the training runs, the evaluation results
with links that open each test tune's recording and my model's render, how the variants compare,
where the blind test and its results are, and the cost. Its tables
come from the evaluation ([model evaluation](../testing/model-evaluation.md)).

1. **Melody** (left on wide screens): the library as cards in groups, each with its title, length and
   a small piano roll, and marked **Rendered** when the chosen model source's voice and variant
   (my open voice's default variant while another source is chosen) has its render kept, so it
   plays at once; or a MIDI file of the user's own, dropped or chosen. The file is checked in
   the browser against the [upload limits](api.md#limits-and-protection) and played by the browser
   sources from there; it reaches the API only when a model source needs its curves.
2. **Listen** (right on wide screens, kept in view while the list scrolls): the melody's title and
   provenance, then
   - the **source** switch: sine wave, sampled trombone, professional model, or my model with a
     voice choice (see [product](../product/overview.md#using-the-app)), and for a test tune my
     real recording in the voices it was recorded in, each showing whether its sound is ready;
   - for a model source, its **size** (default or larger) and **training** (30k or 90k steps),
     which together pick the [variant](model.md#variants); one not deployed reads "Not trained
     yet";
   - a **piano roll** of the melody, slides drawn as slides, lit up to a moving playhead, which
     can be clicked or dragged to seek;
   - one **player** for every source: play and pause (also the space bar), a seek slider, the
     time, and download;
   - the notes-moved notice and the model release, and **What the model hears**: the curves chart
     ([Recharts](../../decisions/0015-curves-chart.md)) of pitch, in note names, and loudness over
     time, with a table of the values every 0.1 s as its text alternative.
3. **Comparing**: switching source while playing carries on from the same moment in the new
   source's sound, so sources can be compared bar by bar. Sounds are decoded once and kept for the
   melody.

On narrow screens the two parts stack, and a player docked to the foot of the screen appears while
the main one is out of view.

The melody, source, voice and variant are kept in the address
(`?melody=…&source=…&voice=…&variant=…`, the voice only where it applies; the variant stays while
another source plays, so it is still chosen on coming back to a model) so a choice
can be shared and survives a reload; an uploaded file cannot be, so choosing one drops the melody.

## Browser sources

| Source           | Implementation                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sine wave        | Web Audio sine, frequency `440 × 2^((note − 69) / 12)` Hz, following pitch bend; steps between legato notes; silent in rests                                              |
| Sampled trombone | A General MIDI soundfont trombone rendered by `spessasynth_core`, following pitch bend and attacking every note afresh ([0014](../../decisions/0014-sampled-trombone.md)) |

Both use the same MIDI parsing and one-note-at-a-time rules as the model sources
([conversion](performance-conversion.md)). Both are rendered offline to 48 kHz as soon as a melody
is chosen, played from that buffer, and downloaded as WAV.

## Real recordings

A test tune's real recording is fetched from the API only once chosen, decoded in the browser and
moved so the playing starts with the melody's first note, as the recording has a lead-in. It is
played as recorded, so its tempo is the player's, not the MIDI file's. It downloads as WAV.

## Model renders

Every model render runs on a paid GPU, so choosing a model source asks for nothing that costs
money. For a voice whose variant is deployed it looks the render up ("Checking for a saved
render…"): one already kept loads and plays at once, as the browser's sources do. Otherwise it
offers a **Render** button, saying a render takes seconds, or a minute or two if the GPU has been
asleep; a lookup that fails offers it too. A voice with no trained model offers to show what it
would hear (its curves) instead. Once asked for, a melody's render in a voice and variant is kept,
so switching back to it asks for nothing again, and a finished render marks its melody in the
list.

While a model render is pending the UI shows its stage (queued, starting the GPU, rendering),
elapsed time and why a cold start takes longer. Failures say what happened and offer a retry. The
finished render is decoded in the browser and played through the same player as the other
sources.

## Quality

- WCAG 2.2 AA, including keyboard operation, text at 4.5:1 and meaningful graphics at 3:1 in both
  themes, reduced motion respected, and text alternatives for the piano roll and curves chart.
- Lighthouse accessibility and best practices at 100, and performance at least 90, on the
  production build.
- Server state through TanStack Query.
- Errors reported to Sentry ([observability](../operations/observability.md)).
- Profile rendering with React DevTools against a profiling build when interaction feels slow.
