# Melody library

The app opens on a library, so it works without an upload.

| Group         | Content                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| Generated     | Scales, arpeggios and a slide showcase using long pitch bends (declaring ±12) |
| Public domain | A few freely licensed tunes; each file's licence is checked and recorded      |
| Test tunes    | The two [held-out tunes](recordings.md#test-set)                              |

Each entry has an id, title, group, MIDI file, source and licence; the app shows the source and
licence beside each title. Every file is produced by a script (`npm run generate`), so it is
reproducible, and a test fails if the committed files differ from what the script writes. Melodies
are single-line and at most 60 s. The library lives in `packages/library`.

Tunes are written once, in a small subset of LilyPond, and transcribed for the project so that
both melody and file are free to use. The same source gives the MIDI file and, for test tunes, the
printable part (`parts/<id>.pdf`, engraved by LilyPond with `npm run engrave -w
@trombone-synth/library`) and the click track (`parts/<id>-click.wav`, counting in one bar). Each
PDF records a fingerprint of its source, and a test fails if it is stale. Test tunes stay within
tenor trombone range (E2 to B♭4) and last 30–45 s.
