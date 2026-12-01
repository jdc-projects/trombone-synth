\version "2.26.0"

#(set-global-staff-size 19)

\paper {
  #(set-paper-size "a4")
  markup-system-spacing.padding = #1
  score-markup-spacing.padding = #3
}

\header {
  title = "Recording session"
  subtitle = "Trombone Synth"
  keywords = "source 17e69d94f9fbbb97"
  tagline = ##f
}

\markup \line { \fontsize #2 \bold "Before you start" }
\markup \wordwrap-string "• Same room, mic position and gain for every take and every mute. Tape the mic stand and where you stand."
\markup \wordwrap-string "• Mic about 1 m from the bell, aimed about 30° off its centre."
\markup \wordwrap-string "• Set the gain once, so your loudest open ff peaks around −6 dBFS, and never touch it again. Mutes are meant to be quieter."
\markup \wordwrap-string "• Turn off all processing: noise suppression, auto gain, compression, EQ, reverb, normalisation."
\markup \wordwrap-string "• Record FLAC (or WAV, converted after), 48 kHz, 24-bit, mono."
\markup \wordwrap-string "• Tune to A = 440. Metronome and clicks in headphones only."
\markup \wordwrap-string "• Harmon: choose stem in or out, keep it that way, and note which."
\markup \wordwrap-string "• Stop for the day when your tone goes: tired tone in the recordings comes back out of the model."
\markup \line { \fontsize #2 \bold "Every take" }
\markup \wordwrap-string "• Start recording, wait 2 seconds, then play."
\markup \wordwrap-string "• Leave a second or two between notes and phrases, as written."
\markup \wordwrap-string "• After the last note, wait 2 seconds, then stop."
\markup \wordwrap-string "• Save the file under the name in the box. Tick it off on the list below."
\markup \wordwrap-string "• Play through small slips. For a big one, record the whole take again: never splice takes."
\markup \vspace #0.5
\markup \wordwrap-string "Play the pages in order: every take open, then cup, then Harmon, with the test tunes at the end of each voice so each mute goes in once. All notes are concert pitch in bass clef; middle C is C4 and first-position B♭ is B♭2. About 10 minutes of playing open and 9 with each mute. Fill in recordings/notes.txt as you go."
\markup \line { \fontsize #2 \bold "Files" }
\markup \fill-line { \column {
      \bold "Open"
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_01_long-tones-pp.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_02_long-tones-mf.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_03_long-tones-ff.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_04_swells.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_05_attacks.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_06_scales.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_07_lip-slurs.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_08_glissandi.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "open_09_free.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/open_low-tide.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/open_clockwork.flac" }
    } \column {
      \bold "Cup mute"
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_01_long-tones-pp.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_02_long-tones-mf.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_03_long-tones-ff.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_04_swells.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_05_attacks.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_06_scales.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_07_lip-slurs.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_08_glissandi.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "cup_09_free.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/cup_low-tide.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/cup_clockwork.flac" }
    } \column {
      \bold "Harmon mute"
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_01_long-tones-pp.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_02_long-tones-mf.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_03_long-tones-ff.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_04_swells.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_05_attacks.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_06_scales.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_07_lip-slurs.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_08_glissandi.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "harmon_09_free.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/harmon_low-tide.flac" }
      \line { \box \transparent "X" \typewriter \fontsize #-2 "test/harmon_clockwork.flac" }
    } }

\bookpart {
  \header { title = "Open" subtitle = "No mute" }
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "1. Long tones, soft" }
  \line { "Record as" \box \typewriter "open_01_long-tones-pp.flac" \italic "in recordings/open/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady pp with a beat's rest between. Keep the level steady: this take sets the voice's pp."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\pp r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "2. Long tones, medium" }
  \line { "Record as" \box \typewriter "open_02_long-tones-mf.flac" \italic "in recordings/open/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady mf with a beat's rest between. Keep the level steady: this take sets the voice's mf."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\mf r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "3. Long tones, loud" }
  \line { "Record as" \box \typewriter "open_03_long-tones-ff.flac" \italic "in recordings/open/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady ff with a beat's rest between. Keep the level steady: this take sets the voice's ff."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\ff r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "4. Swells" }
  \line { "Record as" \box \typewriter "open_04_swells.flac" \italic "in recordings/open/" }
  \wordwrap-string "From pp to ff and back to pp on each note, as smoothly as you can."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 60
    e,2.\pp\<~ | e,2.\ff\>~ | e,4\pp r2 | aes,2.\pp\<~ | aes,2.\ff\>~ | aes,4\pp r2 | c2.\pp\<~ | c2.\ff\>~ | c4\pp r2 | e2.\pp\<~ | e2.\ff\>~ | e4\pp r2 | aes2.\pp\<~ | aes2.\ff\>~ | aes4\pp r2 | c'2.\pp\<~ | c'2.\ff\>~ | c'4\pp r2 | e'2.\pp\<~ | e'2.\ff\>~ | e'4\pp r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "5. Attacks" }
  \line { "Record as" \box \typewriter "open_05_attacks.flac" \italic "in recordings/open/" }
  \wordwrap-string "Tongue every note. Play the whole exercise at p, then again at f, without stopping the recording."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 90
    bes,4\p bes, bes, bes, | bes,8 bes, bes, bes, bes, bes, bes, bes, | r1 | f4 f f f | f8 f f f f f f f | r1 | bes4 bes bes bes | bes8 bes bes bes bes bes bes bes | r1 | d'4 d' d' d' | d'8 d' d' d' d' d' d' d' | r1 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "6. Scales" }
  \line { "Record as" \box \typewriter "open_06_scales.flac" \italic "in recordings/open/" }
  \wordwrap-string "Legato tonguing (a soft \"doo\"), mf: B♭ major, then chromatic."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 80
    \mf bes,4-- c4-- d4-- ees4-- f4-- g4-- a4-- bes4-- c'4-- d'4-- ees'4-- f'4-- ees'4-- d'4-- c'4-- bes4-- a4-- g4-- f4-- ees4-- d4-- c4-- bes,2 | r1 | e,4-- f,4-- fis,4-- g,4-- aes,4-- a,4-- bes,4-- b,4-- c4-- cis4-- d4-- ees4-- e4-- f4-- fis4-- g4-- aes4-- a4-- bes4-- b4-- c'4-- cis'4-- d'4-- ees'4-- e'4-- f'4-- e'4-- ees'4-- d'4-- cis'4-- c'4-- b4-- bes4-- a4-- aes4-- g4-- fis4-- f4-- e4-- ees4-- d4-- cis4-- c4-- b,4-- bes,4-- a,4-- aes,4-- g,4-- fis,4-- f,4-- e,2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "7. Lip slurs" }
  \line { "Record as" \box \typewriter "open_07_lip-slurs.flac" \italic "in recordings/open/" }
  \wordwrap-string "Slur up and back down without moving the slide: first position, then second."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    bes,4\mf^"1st position"( f bes d' | f' d' bes f | bes,2) r2 | a,4^"2nd position"( e a cis' | e' cis' a e | a,2) r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "8. Glissandi" }
  \line { "Record as" \box \typewriter "open_08_glissandi.flac" \italic "in recordings/open/" }
  \wordwrap-string "Slide from 1st to 7th position and back on one partial: slowly (4 beats each way), then quickly. Then the quick ones again at f, then scoops into and falls off F3 and B♭3. Leave out the top pair if it is not comfortable."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    \mf bes,1\glissando | e,1\glissando | bes,4 r4 bes,4\glissando e,4\glissando | bes,4 r2. | f1\glissando | b,1\glissando | f4 r4 f4\glissando b,4\glissando | f4 r2. | bes1\glissando | e1\glissando | bes4 r4 bes4\glissando e4\glissando | bes4 r2. | d'1\glissando | gis1\glissando | d'4 r4 d'4\glissando gis4\glissando | d'4 r2. | f'1\glissando | b1\glissando | f'4 r4 f'4\glissando b4\glissando | f'4 r2. | \f bes,4\glissando e,4\glissando bes,4 r4 | f4\glissando b,4\glissando f4 r4 | bes4\glissando e4\glissando bes4 r4 | d'4\glissando gis4\glissando d'4 r4 | f'4\glissando b4\glissando f'4 r4 | \mf \grace { ees8\glissando } f2^"scoop" r2 | \grace { aes8\glissando } bes2 r2 | f2^"fall" \bendAfter #-4 r2 | bes2 \bendAfter #-4 r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "9. Free playing" }
  \line { "Record as" \box \typewriter "open_09_free.flac" \italic "in recordings/open/" }
  \wordwrap-string "About 2 min of tunes you know well, in mixed styles, sliding between notes wherever it comes naturally. No metronome. Not the test tunes."
}
\markup \vspace #0
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Low Tide" }
  \line { "Record as" \box \typewriter "open_low-tide.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/low-tide-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key f \major \time 4/4 \tempo "Gently" 4 = 72
    f4\mp( a c'2) | bes4.( a8 g2) | a4( f d2) \breathe | c2\glissando f2 \breathe |
      f4\mf( g a bes) | c'2. a4 | bes4( g e c) | f1 \breathe |
      bes2\glissando f2 | g4( a bes d') | c'2( a4 g) | f1\p |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Clockwork" }
  \line { "Record as" \box \typewriter "open_clockwork.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/clockwork-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key bes \major \time 4/4 \tempo "Crisp" 4 = 112
    bes,8-.\f bes,-. d-. f-. bes4-> r | a8-. g-. f-. d-. ees4-> r |
      f4-> r8 f-. g-. a-. bes4-- | c'4.-> bes8-. a2-- |
      d8-.\mf f-. r f-. g4-> f-. | ees8-. d-. c-. d-. ees4-> r |
      r8 f4-> f-> f8-. g-. a-. | bes2-> r |
      bes8-.\f bes-. a-. bes-. c'4-> bes-. | a8-. a-. g-. a-. bes4-> a-. |
      g8-. f-. ees-. d-. c4-> f-> | d4.-> c8-. bes,2-- |
      f8-.\mf d-. f-. bes-. d'4-> r | c'8-. a-. f-. a-. c'4-> r |
      r8 bes-.\f r bes-. a-. g-. f-. a-. | bes4-> f8-. d-. bes,4-> r |
    \bar "|."
  }
  \layout { indent = 0 }
}
}

\bookpart {
  \header { title = "Cup mute" subtitle = "Keep the mute in for every take on these pages" }
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "1. Long tones, soft" }
  \line { "Record as" \box \typewriter "cup_01_long-tones-pp.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady pp with a beat's rest between. Keep the level steady: this take sets the voice's pp. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\pp r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "2. Long tones, medium" }
  \line { "Record as" \box \typewriter "cup_02_long-tones-mf.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady mf with a beat's rest between. Keep the level steady: this take sets the voice's mf. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\mf r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "3. Long tones, loud" }
  \line { "Record as" \box \typewriter "cup_03_long-tones-ff.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady ff with a beat's rest between. Keep the level steady: this take sets the voice's ff. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\ff r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "4. Swells" }
  \line { "Record as" \box \typewriter "cup_04_swells.flac" \italic "in recordings/cup/" }
  \wordwrap-string "From pp to ff and back to pp on each note, as smoothly as you can."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 60
    e,2.\pp\<~ | e,2.\ff\>~ | e,4\pp r2 | aes,2.\pp\<~ | aes,2.\ff\>~ | aes,4\pp r2 | c2.\pp\<~ | c2.\ff\>~ | c4\pp r2 | e2.\pp\<~ | e2.\ff\>~ | e4\pp r2 | aes2.\pp\<~ | aes2.\ff\>~ | aes4\pp r2 | c'2.\pp\<~ | c'2.\ff\>~ | c'4\pp r2 | e'2.\pp\<~ | e'2.\ff\>~ | e'4\pp r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "5. Attacks" }
  \line { "Record as" \box \typewriter "cup_05_attacks.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Tongue every note. Play the whole exercise at p, then again at f, without stopping the recording."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 90
    bes,4\p bes, bes, bes, | bes,8 bes, bes, bes, bes, bes, bes, bes, | r1 | f4 f f f | f8 f f f f f f f | r1 | bes4 bes bes bes | bes8 bes bes bes bes bes bes bes | r1 | d'4 d' d' d' | d'8 d' d' d' d' d' d' d' | r1 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "6. Scales" }
  \line { "Record as" \box \typewriter "cup_06_scales.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Legato tonguing (a soft \"doo\"), mf: B♭ major, then chromatic."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 80
    \mf bes,4-- c4-- d4-- ees4-- f4-- g4-- a4-- bes4-- c'4-- d'4-- ees'4-- f'4-- ees'4-- d'4-- c'4-- bes4-- a4-- g4-- f4-- ees4-- d4-- c4-- bes,2 | r1 | e,4-- f,4-- fis,4-- g,4-- aes,4-- a,4-- bes,4-- b,4-- c4-- cis4-- d4-- ees4-- e4-- f4-- fis4-- g4-- aes4-- a4-- bes4-- b4-- c'4-- cis'4-- d'4-- ees'4-- e'4-- f'4-- e'4-- ees'4-- d'4-- cis'4-- c'4-- b4-- bes4-- a4-- aes4-- g4-- fis4-- f4-- e4-- ees4-- d4-- cis4-- c4-- b,4-- bes,4-- a,4-- aes,4-- g,4-- fis,4-- f,4-- e,2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "7. Lip slurs" }
  \line { "Record as" \box \typewriter "cup_07_lip-slurs.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Slur up and back down without moving the slide: first position, then second."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    bes,4\mf^"1st position"( f bes d' | f' d' bes f | bes,2) r2 | a,4^"2nd position"( e a cis' | e' cis' a e | a,2) r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "8. Glissandi" }
  \line { "Record as" \box \typewriter "cup_08_glissandi.flac" \italic "in recordings/cup/" }
  \wordwrap-string "Slide from 1st to 7th position and back on one partial: slowly (4 beats each way), then quickly. Then the quick ones again at f, then scoops into and falls off F3 and B♭3. Leave out the top pair if it is not comfortable."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    \mf bes,1\glissando | e,1\glissando | bes,4 r4 bes,4\glissando e,4\glissando | bes,4 r2. | f1\glissando | b,1\glissando | f4 r4 f4\glissando b,4\glissando | f4 r2. | bes1\glissando | e1\glissando | bes4 r4 bes4\glissando e4\glissando | bes4 r2. | d'1\glissando | gis1\glissando | d'4 r4 d'4\glissando gis4\glissando | d'4 r2. | f'1\glissando | b1\glissando | f'4 r4 f'4\glissando b4\glissando | f'4 r2. | \f bes,4\glissando e,4\glissando bes,4 r4 | f4\glissando b,4\glissando f4 r4 | bes4\glissando e4\glissando bes4 r4 | d'4\glissando gis4\glissando d'4 r4 | f'4\glissando b4\glissando f'4 r4 | \mf \grace { ees8\glissando } f2^"scoop" r2 | \grace { aes8\glissando } bes2 r2 | f2^"fall" \bendAfter #-4 r2 | bes2 \bendAfter #-4 r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "9. Free playing" }
  \line { "Record as" \box \typewriter "cup_09_free.flac" \italic "in recordings/cup/" }
  \wordwrap-string "About 1 min of tunes you know well, in mixed styles, sliding between notes wherever it comes naturally. No metronome. Not the test tunes."
}
\markup \vspace #0
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Low Tide" }
  \line { "Record as" \box \typewriter "cup_low-tide.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/low-tide-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key f \major \time 4/4 \tempo "Gently" 4 = 72
    f4\mp( a c'2) | bes4.( a8 g2) | a4( f d2) \breathe | c2\glissando f2 \breathe |
      f4\mf( g a bes) | c'2. a4 | bes4( g e c) | f1 \breathe |
      bes2\glissando f2 | g4( a bes d') | c'2( a4 g) | f1\p |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Clockwork" }
  \line { "Record as" \box \typewriter "cup_clockwork.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/clockwork-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key bes \major \time 4/4 \tempo "Crisp" 4 = 112
    bes,8-.\f bes,-. d-. f-. bes4-> r | a8-. g-. f-. d-. ees4-> r |
      f4-> r8 f-. g-. a-. bes4-- | c'4.-> bes8-. a2-- |
      d8-.\mf f-. r f-. g4-> f-. | ees8-. d-. c-. d-. ees4-> r |
      r8 f4-> f-> f8-. g-. a-. | bes2-> r |
      bes8-.\f bes-. a-. bes-. c'4-> bes-. | a8-. a-. g-. a-. bes4-> a-. |
      g8-. f-. ees-. d-. c4-> f-> | d4.-> c8-. bes,2-- |
      f8-.\mf d-. f-. bes-. d'4-> r | c'8-. a-. f-. a-. c'4-> r |
      r8 bes-.\f r bes-. a-. g-. f-. a-. | bes4-> f8-. d-. bes,4-> r |
    \bar "|."
  }
  \layout { indent = 0 }
}
}

\bookpart {
  \header { title = "Harmon mute" subtitle = "Keep the mute in for every take on these pages" }
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "1. Long tones, soft" }
  \line { "Record as" \box \typewriter "harmon_01_long-tones-pp.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady pp with a beat's rest between. Keep the level steady: this take sets the voice's pp. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\pp r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "2. Long tones, medium" }
  \line { "Record as" \box \typewriter "harmon_02_long-tones-mf.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady mf with a beat's rest between. Keep the level steady: this take sets the voice's mf. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\mf r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "3. Long tones, loud" }
  \line { "Record as" \box \typewriter "harmon_03_long-tones-ff.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Every note from E2 to F4, bottom to top, held 2 beats at a steady ff with a beat's rest between. Keep the level steady: this take sets the voice's ff. With the mute, start from the lowest note that speaks cleanly and note it in notes.txt."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 80
    e,2\ff r4 | f,2 r4 | fis,2 r4 | g,2 r4 | aes,2 r4 | a,2 r4 | bes,2 r4 | b,2 r4 | c2 r4 | cis2 r4 | d2 r4 | ees2 r4 | e2 r4 | f2 r4 | fis2 r4 | g2 r4 | aes2 r4 | a2 r4 | bes2 r4 | b2 r4 | c'2 r4 | cis'2 r4 | d'2 r4 | ees'2 r4 | e'2 r4 | f'2 r4 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "4. Swells" }
  \line { "Record as" \box \typewriter "harmon_04_swells.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "From pp to ff and back to pp on each note, as smoothly as you can."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 3/4 \tempo 4 = 60
    e,2.\pp\<~ | e,2.\ff\>~ | e,4\pp r2 | aes,2.\pp\<~ | aes,2.\ff\>~ | aes,4\pp r2 | c2.\pp\<~ | c2.\ff\>~ | c4\pp r2 | e2.\pp\<~ | e2.\ff\>~ | e4\pp r2 | aes2.\pp\<~ | aes2.\ff\>~ | aes4\pp r2 | c'2.\pp\<~ | c'2.\ff\>~ | c'4\pp r2 | e'2.\pp\<~ | e'2.\ff\>~ | e'4\pp r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "5. Attacks" }
  \line { "Record as" \box \typewriter "harmon_05_attacks.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Tongue every note. Play the whole exercise at p, then again at f, without stopping the recording."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 90
    bes,4\p bes, bes, bes, | bes,8 bes, bes, bes, bes, bes, bes, bes, | r1 | f4 f f f | f8 f f f f f f f | r1 | bes4 bes bes bes | bes8 bes bes bes bes bes bes bes | r1 | d'4 d' d' d' | d'8 d' d' d' d' d' d' d' | r1 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "6. Scales" }
  \line { "Record as" \box \typewriter "harmon_06_scales.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Legato tonguing (a soft \"doo\"), mf: B♭ major, then chromatic."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 80
    \mf bes,4-- c4-- d4-- ees4-- f4-- g4-- a4-- bes4-- c'4-- d'4-- ees'4-- f'4-- ees'4-- d'4-- c'4-- bes4-- a4-- g4-- f4-- ees4-- d4-- c4-- bes,2 | r1 | e,4-- f,4-- fis,4-- g,4-- aes,4-- a,4-- bes,4-- b,4-- c4-- cis4-- d4-- ees4-- e4-- f4-- fis4-- g4-- aes4-- a4-- bes4-- b4-- c'4-- cis'4-- d'4-- ees'4-- e'4-- f'4-- e'4-- ees'4-- d'4-- cis'4-- c'4-- b4-- bes4-- a4-- aes4-- g4-- fis4-- f4-- e4-- ees4-- d4-- cis4-- c4-- b,4-- bes,4-- a,4-- aes,4-- g,4-- fis,4-- f,4-- e,2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "7. Lip slurs" }
  \line { "Record as" \box \typewriter "harmon_07_lip-slurs.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Slur up and back down without moving the slide: first position, then second."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    bes,4\mf^"1st position"( f bes d' | f' d' bes f | bes,2) r2 | a,4^"2nd position"( e a cis' | e' cis' a e | a,2) r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "8. Glissandi" }
  \line { "Record as" \box \typewriter "harmon_08_glissandi.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "Slide from 1st to 7th position and back on one partial: slowly (4 beats each way), then quickly. Then the quick ones again at f, then scoops into and falls off F3 and B♭3. Leave out the top pair if it is not comfortable."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key c \major \time 4/4 \tempo 4 = 60
    \mf bes,1\glissando | e,1\glissando | bes,4 r4 bes,4\glissando e,4\glissando | bes,4 r2. | f1\glissando | b,1\glissando | f4 r4 f4\glissando b,4\glissando | f4 r2. | bes1\glissando | e1\glissando | bes4 r4 bes4\glissando e4\glissando | bes4 r2. | d'1\glissando | gis1\glissando | d'4 r4 d'4\glissando gis4\glissando | d'4 r2. | f'1\glissando | b1\glissando | f'4 r4 f'4\glissando b4\glissando | f'4 r2. | \f bes,4\glissando e,4\glissando bes,4 r4 | f4\glissando b,4\glissando f4 r4 | bes4\glissando e4\glissando bes4 r4 | d'4\glissando gis4\glissando d'4 r4 | f'4\glissando b4\glissando f'4 r4 | \mf \grace { ees8\glissando } f2^"scoop" r2 | \grace { aes8\glissando } bes2 r2 | f2^"fall" \bendAfter #-4 r2 | bes2 \bendAfter #-4 r2 |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "9. Free playing" }
  \line { "Record as" \box \typewriter "harmon_09_free.flac" \italic "in recordings/harmon/" }
  \wordwrap-string "About 1 min of tunes you know well, in mixed styles, sliding between notes wherever it comes naturally. No metronome. Not the test tunes."
}
\markup \vspace #0
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Low Tide" }
  \line { "Record as" \box \typewriter "harmon_low-tide.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/low-tide-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key f \major \time 4/4 \tempo "Gently" 4 = 72
    f4\mp( a c'2) | bes4.( a8 g2) | a4( f d2) \breathe | c2\glissando f2 \breathe |
      f4\mf( g a bes) | c'2. a4 | bes4( g e c) | f1 \breathe |
      bes2\glissando f2 | g4( a bes d') | c'2( a4 g) | f1\p |
    \bar "|."
  }
  \layout { indent = 0 }
}
\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold "Test tune: Clockwork" }
  \line { "Record as" \box \typewriter "harmon_clockwork.flac" \italic "in recordings/test/" }
  \wordwrap-string "Play from this part with packages/library/parts/clockwork-click.wav in your headphones; it counts in one bar. Play the notes and slides as written."
}
\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key bes \major \time 4/4 \tempo "Crisp" 4 = 112
    bes,8-.\f bes,-. d-. f-. bes4-> r | a8-. g-. f-. d-. ees4-> r |
      f4-> r8 f-. g-. a-. bes4-- | c'4.-> bes8-. a2-- |
      d8-.\mf f-. r f-. g4-> f-. | ees8-. d-. c-. d-. ees4-> r |
      r8 f4-> f-> f8-. g-. a-. | bes2-> r |
      bes8-.\f bes-. a-. bes-. c'4-> bes-. | a8-. a-. g-. a-. bes4-> a-. |
      g8-. f-. ees-. d-. c4-> f-> | d4.-> c8-. bes,2-- |
      f8-.\mf d-. f-. bes-. d'4-> r | c'8-. a-. f-. a-. c'4-> r |
      r8 bes-.\f r bes-. a-. g-. f-. a-. | bes4-> f8-. d-. bes,4-> r |
    \bar "|."
  }
  \layout { indent = 0 }
}
}
