# Recording

## Context

How to record the training and test audio for Model A: about 10 minutes open and 9 with each
mute, plus the two test tunes in every voice, which are kept out of training. Requirements:
[recordings](../specs/data/recordings.md).

The model learns how pitch and loudness turn into sound, so the takes cover the whole range, the
full dynamic range and every way of joining notes: tongued, legato, lip slurs and slides.

**Play from the booklet:**
[`packages/library/parts/recording-session.pdf`](../../packages/library/parts/recording-session.pdf).
It has every take in order, with its notation, file name and folder, and a checklist of files on
the first page. It is generated from `packages/library/scripts/session.ts` (`npm run generate`,
then `npm run engrave` with LilyPond 2.26.0), which also lists the files a complete set holds.

All notes are concert pitch in bass clef, using scientific pitch names (middle C is C4). Open
first-position B♭ is B♭2, the second line up. Treble-clef (brass band) parts are written a major
ninth above concert pitch, so concert B♭2 is written as middle C.

## Execution

### Setup

Keep the room, mic position and gain identical for every session and every mute, so the only
things that change between files are the player and the mute.

- **Room:** a furnished room with soft surfaces. Avoid bathrooms, hallways and bare rooms, because
  echo blurs the pitch tracking. Close windows and switch off anything that hums.
- **Mic:** a USB or interface microphone is best. A phone will only do with a recorder app that
  can switch off all processing.
- **Mic position:** about 1 m from the bell, aimed about 30° off its centre. Mark the stand and
  where you stand with tape.
- **Format:** FLAC, 48 kHz, 24-bit, mono. If the recorder only saves WAV, convert afterwards (for
  example `ffmpeg -i in.wav -sample_fmt s32 -ar 48000 -ac 1 out.flac`, which keeps 24 bits).
- **No processing:** turn off noise suppression, auto gain, compression, EQ, reverb and
  normalisation.
- **Gain:** set it once, so the loudest open ff peaks around −6 dBFS and never clips, then never
  change it, mutes included. Mutes are meant to sound quieter, and the model should learn that.
- **Tuning:** A = 440 Hz at the start of each session.
- **Metronome and clicks:** headphones only; never audible in the recording.
- **Mutes:** the same cup and Harmon mute throughout. With the Harmon, choose stem in or stem out,
  keep it that way, and note which.
- **One note at a time:** no backing track, singing or talking during takes. Slide and breath
  noise is fine.
- **Fatigue:** stop for the day when your tone goes. Tired tone in the training data comes back
  out of the model.

Fill in `recordings/notes.txt` as you go: the mic, gain setting, Harmon stem, each session's date,
and the lowest and highest note that spoke cleanly in each voice.

### Each take

1. Start recording, wait 2 seconds, then play.
2. Leave a second or two between notes and phrases, as written. The long tones' rests are how
   their notes are found, so keep them.
3. After the last note, wait 2 seconds, then stop.
4. Save under the name in the booklet, in `recordings/<voice>/` or `recordings/test/`.
5. Play through small slips. For a big one, record the whole take again; never splice takes.

### Order

Every take open, then cup, then Harmon, with the test tunes at the end of each voice so each mute
goes in once. A session can stop between any two takes.

| #   | Take                  | How                                                                                          | Open    | Mutes   |
| --- | --------------------- | -------------------------------------------------------------------------------------------- | ------- | ------- |
| 1–3 | Long tones pp, mf, ff | E2 to F4 chromatically, 2 beats each with a beat's rest, ♩ = 80; one file per dynamic        | 3 min   | 3 min   |
| 4   | Swells                | E2 A♭2 C3 E3 A♭3 C4 E4, pp to ff and back over 7 beats, ♩ = 60                               | 1 min   | 1 min   |
| 5   | Attacks               | B♭2, F3, B♭3, D4: four tongued crotchets then eight quavers, ♩ = 90; once p, once f          | 1 min   | 1 min   |
| 6   | Scales                | Legato-tongued crotchets at mf, ♩ = 80: B♭ major B♭2–F4 and back, chromatic E2–F4 and back   | 1 min   | 1 min   |
| 7   | Lip slurs             | 1st position B♭2 F3 B♭3 D4 F4 and back, then 2nd position A2 E3 A3 C♯4 E4 and back           | 0.5 min | 0.5 min |
| 8   | Glissandi             | 1st to 7th position on each partial, slow then fast at mf, fast again at f; scoops and falls | 2 min   | 2 min   |
| 9   | Free playing          | Tunes you know well, mixed styles, sliding where it comes naturally; no metronome            | 2 min   | 1 min   |
| —   | Test tunes            | _Low Tide_ and _Clockwork_, from the part, with the click track in headphones                | 1.2 min | 1.2 min |

With a mute the bottom notes often won't speak: start each run from the lowest clean note, and
note it. Skip pedal notes. Leave out the top glissando pair (F4 to B3) if it is not comfortable.

The long tones are three passes on purpose. They are the separate notes each voice's range and
loudness range are measured from ([features](../specs/data/features.md)), which needs every note
heard at least three times and at its softest and loudest.

### Test tunes

_Low Tide_ (lyrical, with slides) and _Clockwork_ (articulated) are in the booklet. Each has a
click track (`packages/library/parts/<tune>-click.wav`) that counts in one bar. Play the notes and
slides as written; small timing differences are fine, because evaluation aligns each recording
with its MIDI file. Never play them in the free-playing takes: they must stay out of training.

## Validation

- Listen to a few seconds of every file on headphones: no clipping, no metronome bleed, no
  processing.
- Every file on the booklet's checklist exists, in the right folder.
- Every file is 48 kHz, 24-bit, mono:

  ```bash
  ffprobe -v error -show_entries stream=sample_rate,channels,bits_per_raw_sample -of csv=p=0 recordings/*/*.flac
  ```

  Each line reads `48000,1,24`.

- `recordings/notes.txt` is filled in.
