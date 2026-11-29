# Recording

## Context

How to capture the training and test audio. Requirements:
[recordings](../specs/data/recordings.md).

## Execution

1. Fix the microphone position and gain; note them in `recordings/notes.txt`, and whether the
   Harmon stem is in or out. Do not change them between sessions.
2. Do a loud test take in each voice and check nothing clips.
3. Record each voice: long notes across the range at soft, medium and loud; scales and arpeggios
   (slurred and tongued); glissandi up and down; free phrases.
4. Note the lowest and highest clean note per voice.
5. Record both test tunes in all three voices, playing from the part in `packages/library/parts`
   with its click track in headphones only. Trim the one-bar count-in so the recording starts on
   the tune's first beat, like the MIDI file.
6. Export 48 kHz / 24-bit / mono FLAC, name the files as specified and commit them.

## Validation

```bash
ffprobe -v error -show_entries stream=sample_rate,channels,bits_per_raw_sample -of csv=p=0 recordings/open/*.flac
```

Each line reads `48000,1,24`.
