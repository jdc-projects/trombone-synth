\version "2.26.0"

#(set-global-staff-size 24)

\header {
  title = "Clockwork"
  subtitle = "Trombone Synth test tune"
  composer = "Original"
  keywords = "source 8a807e40d60557f3"
  tagline = ##f
}

\paper {
  #(set-paper-size "a4")
  system-count = 4
}

\score {
  \new Staff \with { instrumentName = "Trombone" } {
    \override Glissando.thickness = 3
    \clef bass
    \key bes \major
    \time 4/4
    \tempo "Crisp" 4 = 112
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
  \layout {}
}
