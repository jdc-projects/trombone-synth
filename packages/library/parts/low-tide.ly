\version "2.26.0"

#(set-global-staff-size 24)

\header {
  title = "Low Tide"
  subtitle = "Trombone Synth test tune"
  composer = "Original"
  keywords = "source 5eecfeadb2138420"
  tagline = ##f
}

\paper {
  #(set-paper-size "a4")
  system-count = 3
}

\score {
  \new Staff \with { instrumentName = "Trombone" } {
    \override Glissando.thickness = 3
    \clef bass
    \key f \major
    \time 4/4
    \tempo "Gently" 4 = 72
    f4\mp( a c'2) | bes4.( a8 g2) | a4( f d2) \breathe | c2\glissando f2 \breathe |
    f4\mf( g a bes) | c'2. a4 | bes4( g e c) | f1 \breathe |
    bes2\glissando f2 | g4( a bes d') | c'2( a4 g) | f1\p |
    \bar "|."
  }
  \layout {}
}
