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
- Until [decision 0012](../../decisions/0012-pitch-tracker.md) is settled the tracker is pYIN
  (librosa), run at 16 kHz between 50 and 1500 Hz. Its longer window widens voiced regions evenly
  at both ends, without moving them.

**Pitch tracking must keep slides intact.** Smoothing that removes sudden jumps can also flatten
glissandi, so any post-processing is checked on the glissando recordings, with plots kept as
evidence.

From the training audio, each voice also yields its pitch range, loudness range, attack and release
shapes and note-transition shapes for the [manifest](model-artefacts.md).

| Statistic       | Measured from                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Range           | Named single notes, at the octave their audio is in: the widest run of neighbouring notes each heard at least 3 times (no pedal gap) |
| Loudness range  | Quietest and loudest note level (median over voiced frames) of the notes in the range                                                |
| Silence         | Median over files of each file's quietest 1 %                                                                                        |
| Attack, release | Notes in the range, between 5 % and 95 % of the way from silence to their level                                                      |
| Transitions     | Changes of note in phrases (not glissandi): tongued if loudness dips 6 dB below both notes, slurred otherwise                        |

A shape is the median duration and the median progress at 21 even moments; one seen fewer than 3
times is null. The tongued gap is the 10th percentile of dips, the shortest gaps players leave.

## Splits

- Split **by file**, never by random slices: no recording appears in both training and validation.
  Each note cut from a multi-note file is a separate take, so counts as a file.
- The split is deterministic and recorded with the run: a file validates when the SHA-256 of its id
  falls in the lowest tenth, so adding a file moves no other.
- `recordings/test/` is excluded from training and validation.
- A data hash over the input files and their split identifies the dataset: SHA-256 over each
  file's id, the SHA-256 of its source file and its split.

## Output

`npm run data` builds each dataset into `data/<dataset>/`: 24-bit FLAC under `audio/`, one
`.npy` table of the curves per file under `features/`, and `dataset.json` with the sources, their
durations, every file and its split, the data hash and the statistics.
