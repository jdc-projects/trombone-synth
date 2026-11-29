# Features and splits

## Curves

| Feature      | Definition                                       |
| ------------ | ------------------------------------------------ |
| `f0Hz`       | Fundamental frequency, 250 frames per second     |
| `loudnessDb` | Perceptually (A-) weighted loudness, same frames |

Training, evaluation and inference use identical definitions.

**Pitch tracking must keep slides intact.** Smoothing that removes sudden jumps can also flatten
glissandi, so any post-processing is checked on the glissando recordings, with plots kept as
evidence.

From the training audio, each voice also yields its pitch range, loudness range, attack and release
shapes and note-transition shapes for the [manifest](model-artefacts.md).

## Splits

- Split **by file**, never by random slices: no recording appears in both training and validation.
- The split is deterministic and recorded with the run.
- `recordings/test/` is excluded from training and validation.
- A data hash over the input files and their split identifies the dataset.
