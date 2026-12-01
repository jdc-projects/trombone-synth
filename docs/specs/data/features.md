# Features and splits

## Curves

| Feature      | Definition                                                                 |
| ------------ | -------------------------------------------------------------------------- |
| `f0Hz`       | Fundamental frequency, 250 frames per second, held through unvoiced frames |
| `loudnessDb` | Perceptually (A-) weighted loudness, same frames                           |
| `voiced`     | Whether the tracker heard a pitch in the frame (training data only)        |

Training, evaluation and inference use identical definitions, from
`apps/model/src/trombone_model/data/features.py`:

- Frame _n_ is centred on sample 192 _n_ at 48 kHz, so a file of _s_ samples has ⌊_s_/192⌋ + 1.
- Loudness is the A-weighted mean square of a 2048-sample Hann window, in dB relative to a
  full-scale sine, floored at −120 dB.
- The tracker is pYIN (librosa), run at 16 kHz between 50 and 1500 Hz
  ([decision 0019](../../decisions/0019-pitch-tracker.md)). Its longer window widens voiced regions
  evenly at both ends, without moving them.

**Pitch tracking must keep slides intact.** Smoothing that removes sudden jumps can also flatten
glissandi, so any change of tracker or post-processing is checked on the glissando recordings, with
plots kept as evidence, as for decision 0019. A test holds the tracker to a synthetic glide of
known pitch.

From the training audio, each voice also yields, from its own files alone, its pitch range, loudness range, attack and release
shapes and note-transition shapes for the [manifest](model-artefacts.md).

| Statistic       | Measured from                                                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Range           | Plainly played named notes, within two semitones of their name or an octave below it (the audio decides): the widest run of neighbouring notes each heard at least 3 times (no pedal gap) |
| Loudness range  | Quietest and loudest note level (median over voiced frames) of the notes in the range                                                                                                     |
| Silence         | Median over files of each file's quietest 1 %                                                                                                                                             |
| Attack, release | Notes in the range, between 5 % and 95 % of the way from silence to their level                                                                                                           |
| Transitions     | Changes of note in phrases (not glissandi): tongued if loudness dips 6 dB below both notes, slurred otherwise                                                                             |

A shape is the median duration and the median progress at 21 even moments. The tongued gap runs
from where the earlier note starts to fall to where the sound returns, as the conversion uses it;
the 10th percentile is taken, the shortest gaps players leave. A build fails rather than write
statistics the manifest contract would refuse: a shape seen fewer than 3 times, a range under an
octave or an empty loudness range.

## Splits

- Split **by file**, never by random slices: no recording appears in both training and validation.
  The notes cut from a multi-note file go together.
- The split is deterministic and recorded with the run: a recording validates when the SHA-256 of
  its source and name falls in the lowest tenth, so adding one moves no other.
- `recordings/test/` is excluded from training and validation.
- A data hash over the input files and their split identifies the dataset: SHA-256 over each
  file's id, the SHA-256 of its source file and its split.

## Output

`npm run data` builds each dataset into `data/<dataset>/`: 24-bit FLAC under `audio/`, one
`.npy` table of the curves per file under `features/`, and `dataset.json` with the sources, their
durations, every file with its voice and split, the data hash and each voice's statistics.

| Dataset        | Sources                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `professional` | The [external samples](external-samples.md), downloaded; one voice                                                                                                  |
| `mine`         | The committed [recordings](recordings.md), voiced by folder; long tones cut into each voice's clean range from `notes.txt`; one gain for all, so mutes stay quieter |
