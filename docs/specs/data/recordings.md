# Recordings

| Property  | Value                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Format    | FLAC, 48 kHz, 24-bit, mono                                                                                              |
| Equipment | Same microphone and gain for every session and voice                                                                    |
| Location  | `recordings/{open,cup,harmon,test}/`, committed so the repository is self-contained (about 150 MB)                      |
| Names     | `<voice>_<nn>_<exercise>.flac`, as listed in `packages/library/scripts/session.ts`                                      |
| Notes     | `recordings/notes.txt`: microphone, gain, Harmon stem in or out, session dates, lowest and highest clean note per voice |
| Amount    | Open about 10 min; cup and Harmon about 9 min each                                                                      |

Each voice plays the same nine takes ([runbook](../../runbooks/recording.md)). Three are the
long tones, every note from E2 (or the lowest clean note) to F4 at pp, mf and ff, separated by
rests: these are the voice's named notes, which its range and loudness range are measured from
([features](features.md)). The rest are swells, attacks, scales, lip slurs, glissandi (also
used to check pitch tracking) and free playing, whose notes are not named.

## Test set

`test/` holds two short tunes, each recorded in all three voices: _Low Tide_ (40 s, lyrical with a
couple of slides) and _Clockwork_ (34 s, articulated and rhythmic). **Never train on them.**

For each tune, before recording, the repository provides a printable bass-clef part, the matching
MIDI file and a click track at its tempo. The tunes are played from the part, so the MIDI matches
the recording. Test file names are `<voice>_<tune>.flac`, for example `cup_low-tide.flac`.
