# Melody library

The app opens on a library, so it works without an upload.

| Group         | Content                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| Generated     | Scales, arpeggios and a slide showcase using long pitch bends (declaring ±12) |
| Public domain | A few freely licensed tunes; each file's licence is checked and recorded      |
| Test tunes    | The two [held-out tunes](recordings.md#test-set)                              |

Each entry has an id, title, group, MIDI file, source and licence. Generated files are produced by
a script (`npm run generate`), so they are reproducible, and a test fails if the committed files
differ from what the script writes. Melodies are single-line and at most 60 s. The library lives
in `packages/library`.
