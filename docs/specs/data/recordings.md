# Recordings

| Property  | Value                                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------------- |
| Format    | FLAC, 48 kHz, 24-bit, mono                                                                               |
| Equipment | Same microphone and gain for every session and voice                                                     |
| Location  | `recordings/{open,cup,harmon,test}/`, committed so the repository is self-contained (about 150 MB)       |
| Names     | `<voice>_<nn>_<exercise>.flac`                                                                           |
| Notes     | `recordings/notes.txt`: microphone, gain, Harmon stem in or out, lowest and highest clean note per voice |
| Amount    | Open about 10 min; cup and Harmon about 9 min each                                                       |

The material includes glissandi, which are used to check pitch tracking.

## Test set

`test/` holds two short tunes (30–45 s each), each recorded in all three voices: one lyrical with a
couple of slides, one articulated and rhythmic. **Never train on them.**

For each tune, before recording, the repository provides a printable bass-clef part, the matching
MIDI file and a click track at its tempo. The tunes are played from the part, so the MIDI matches
the recording. Test file names are `<voice>_<nn>_<tune>.flac`.
