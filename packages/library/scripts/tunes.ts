import type { Tune } from './score.ts';

/** The held-out tunes, written for this project and recorded in every voice. */
export const TEST_TUNES: Tune[] = [
  {
    id: 'low-tide',
    title: 'Low Tide',
    composer: 'Original',
    key: 'f \\major',
    beatsPerBar: 4,
    bpm: 72,
    character: 'Gently',
    music: `
      f4\\mp( a c'2) | bes4.( a8 g2) | a4( f d2) \\breathe | c2\\glissando f2 \\breathe |
      f4\\mf( g a bes) | c'2. a4 | bes4( g e c) | f1 \\breathe |
      bes2\\glissando f2 | g4( a bes d') | c'2( a4 g) | f1\\p |
    `,
  },
  {
    id: 'clockwork',
    title: 'Clockwork',
    composer: 'Original',
    key: 'bes \\major',
    beatsPerBar: 4,
    bpm: 112,
    character: 'Crisp',
    music: `
      bes,8-.\\f bes,-. d-. f-. bes4-> r | a8-. g-. f-. d-. ees4-> r |
      f4-> r8 f-. g-. a-. bes4-- | c'4.-> bes8-. a2-- |
      d8-.\\mf f-. r f-. g4-> f-. | ees8-. d-. c-. d-. ees4-> r |
      r8 f4-> f-> f8-. g-. a-. | bes2-> r |
      bes8-.\\f bes-. a-. bes-. c'4-> bes-. | a8-. a-. g-. a-. bes4-> a-. |
      g8-. f-. ees-. d-. c4-> f-> | d4.-> c8-. bes,2-- |
      f8-.\\mf d-. f-. bes-. d'4-> r | c'8-. a-. f-. a-. c'4-> r |
      r8 bes-.\\f r bes-. a-. g-. f-. a-. | bes4-> f8-. d-. bes,4-> r |
    `,
  },
];

/** Public-domain melodies, transcribed for this project in trombone range. */
export const PUBLIC_DOMAIN_TUNES: Tune[] = [
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    composer: 'Ludwig van Beethoven',
    key: 'bes \\major',
    beatsPerBar: 4,
    bpm: 100,
    character: 'Allegro assai',
    music: `
      d d ees f | f ees d c | bes, bes, c d | d4. c8 c2 |
      d4 d ees f | f ees d c | bes, bes, c d | c4. bes,8 bes,2 |
      c4 c d bes, | c d8( ees) d4 bes, | c d8( ees) d4 c | bes, c f,2 |
      d4 d ees f | f ees d c | bes, bes, c d | c4. bes,8 bes,2 |
    `,
  },
  {
    id: 'twinkle-twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    composer: 'Traditional',
    key: 'bes \\major',
    beatsPerBar: 4,
    bpm: 100,
    character: 'Moderato',
    music: `
      bes, bes, f f | g g f2 | ees4 ees d d | c c bes,2 |
      f4 f ees ees | d d c2 | f4 f ees ees | d d c2 |
      bes,4 bes, f f | g g f2 | ees4 ees d d | c c bes,2 |
    `,
  },
  {
    id: 'frere-jacques',
    title: 'Frère Jacques',
    composer: 'Traditional',
    key: 'f \\major',
    beatsPerBar: 4,
    bpm: 100,
    character: 'Moderato',
    music: `
      f g a f | f g a f | a bes c'2 | a4 bes c'2 |
      c'8 d' c' bes a4 f | c'8 d' c' bes a4 f | f c f2 | f4 c f2 |
    `,
  },
];
