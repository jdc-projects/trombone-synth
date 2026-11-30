# External samples

Training data for Model B, about as much as is recorded for the open voice (about 10 min).

| Source                                                        | Content                                                    | Terms                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| University of Iowa Musical Instrument Samples, tenor trombone | Notes at pp, mf, ff, recorded anechoically; AIFF, 44.1 kHz | No restrictions on use                                 |
| Philharmonia sound samples, trombone                          | Isolated notes and articulations                           | Free to use; **must not be redistributed as they are** |

- `npm run data:professional` downloads them, verifies checksums and records what was used. They are
  never committed, published or baked into an image: everything stays under the ignored `data/`.
- Files are resampled to 48 kHz, multi-note files are split, silence is trimmed and level is
  normalised per source.
- Differences between the sources (room, codec, level) and from the own recordings are noted in
  the evaluation.

## What each source provides

Measured by the pipeline (`data/professional/dataset.json` reports it on every build):

| Source       | Files used                                                                                     | Recorded | After trimming |
| ------------ | ---------------------------------------------------------------------------------------------- | -------- | -------------- |
| Iowa         | 12 mono AIFFs, E2–C5 at three dynamics; 99 notes once split                                    | 7.3 min  | 4.4 min        |
| Philharmonia | 831 mono MP3s from `Brass.zip`: notes of four lengths, long notes, phrases in 11 articulations | 25.2 min | 22.2 min       |

Together about 26 min, well over the target, so nothing more is needed.

- **Iowa:** the pre-2012 page's archive is used. Each file holds a chromatic run of separate
  notes, named by its first and last note. The 2012 edition offers only ff, and some ff links on
  the older page are broken, but its archive has every dynamic.
- **Philharmonia:** some file names are an octave above the note recorded (most forte and
  fortissimo notes), so octaves come from the audio, not the name; the low ones are pedal notes.
  Every file is used. Levels barely follow the dynamic markings (median pianissimo about 5 dB
  below fortissimo, against about 26 dB for Iowa), so this source says little about dynamics.
- **Slurs:** most changes in the legato phrases dip like tongued ones (legato tonguing), so the
  slurred shape rests on few examples (6). The open-voice recordings should include true slurs.
