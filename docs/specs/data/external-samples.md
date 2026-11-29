# External samples

Training data for Model B, about as much as is recorded for the open voice (about 10 min).

| Source                                                        | Content                                                    | Terms                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| University of Iowa Musical Instrument Samples, tenor trombone | Notes at pp, mf, ff, recorded anechoically; AIFF, 44.1 kHz | No restrictions on use                                 |
| Philharmonia sound samples, trombone                          | Isolated notes and articulations                           | Free to use; **must not be redistributed as they are** |

- A script downloads them, verifies checksums and records what was used. They are never committed,
  published or baked into an image.
- Files are resampled to 48 kHz, multi-note files are split, silence is trimmed and level is
  normalised per source.
- Differences between the sources (room, codec, level) and from the own recordings are noted in
  the evaluation.
