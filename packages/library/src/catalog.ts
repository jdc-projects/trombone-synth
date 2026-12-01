import type { MelodyGroup } from '@trombone-synth/contracts';

export interface LibraryEntry {
  id: string;
  title: string;
  group: MelodyGroup;
  source: string;
  licence: string;
}

const GENERATED = {
  group: 'generated',
  source: 'An exercise written for this project',
  licence: 'GPL-3.0-only',
} as const;

const ORIGINAL = {
  group: 'test',
  source: 'Written for this project',
  licence: 'GPL-3.0-only',
} as const;

const transcribed = (composer: string) =>
  ({
    group: 'public-domain',
    source: `${composer}; transcribed for this project`,
    licence: 'Melody in the public domain; transcription GPL-3.0-only',
  }) as const;

/** Every library melody; files live in `files/<id>.mid`. */
export const CATALOG: readonly LibraryEntry[] = [
  { id: 'slide-showcase', title: 'Slide showcase', ...GENERATED },
  { id: 'legato-phrase', title: 'Legato phrase', ...GENERATED },
  { id: 'b-flat-major-scale', title: 'B♭ major scale', ...GENERATED },
  { id: 'f-major-arpeggio', title: 'F major arpeggio', ...GENERATED },
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    ...transcribed('Ludwig van Beethoven, Symphony No. 9 (1824)'),
  },
  {
    id: 'twinkle-twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    ...transcribed('Traditional French melody (18th century)'),
  },
  { id: 'frere-jacques', title: 'Frère Jacques', ...transcribed('Traditional French round') },
  { id: 'low-tide', title: 'Low Tide', ...ORIGINAL },
  { id: 'clockwork', title: 'Clockwork', ...ORIGINAL },
];
