/**
 * The recording session, defined once: every take in order, its file name, its music and how to
 * play it. Engraved into a booklet to play from, front to back (`recording-session.pdf`), and the
 * list of files a complete set of recordings holds. Pitches are absolute (`c` is C3).
 */
import { createHash } from 'node:crypto';

import { LILYPOND_VERSION, type Tune } from './score.ts';
import { TEST_TUNES } from './tunes.ts';

/** The booklet's name among the parts. */
export const SESSION_BOOKLET = 'recording-session';

export interface Voice {
  id: 'open' | 'cup' | 'harmon';
  name: string;
  /** Minutes of free playing in this voice. */
  freeMinutes: number;
}

export const SESSION_VOICES: readonly Voice[] = [
  { id: 'open', name: 'Open', freeMinutes: 2 },
  { id: 'cup', name: 'Cup mute', freeMinutes: 1 },
  { id: 'harmon', name: 'Harmon mute', freeMinutes: 1 },
];

/** Music to engrave, in LilyPond. */
interface Music {
  time: string;
  bpm: number;
  notes: string;
}

export interface Exercise {
  id: string;
  title: string;
  /** How to play it, beyond what the notation shows. */
  how: (voice: Voice) => string;
  music?: Music;
  /** Notes, in order, a take plays as separate notes: the basis of each voice's range. */
  named?: readonly string[];
}

/** E2 to F4, every semitone: the core range. */
// prettier-ignore
const CHROMATIC = [
  'e,', 'f,', 'fis,', 'g,', 'aes,', 'a,', 'bes,', 'b,',
  'c', 'cis', 'd', 'ees', 'e', 'f', 'fis', 'g', 'aes', 'a', 'bes', 'b',
  "c'", "cis'", "d'", "ees'", "e'", "f'",
];

const LOWEST_CLEAN = (voice: Voice) =>
  voice.id === 'open'
    ? ''
    : ' With the mute, start from the lowest note that speaks cleanly and note it in notes.txt.';

const longTones = (dynamic: 'pp' | 'mf' | 'ff', word: string): Exercise => ({
  id: `long-tones-${dynamic}`,
  title: `Long tones, ${word}`,
  how: (voice) =>
    `Every note from E2 to F4, bottom to top, held 2 beats at a steady ${dynamic} with a beat's rest between. Keep the level steady: this take sets the voice's ${dynamic}.${LOWEST_CLEAN(voice)}`,
  music: {
    time: '3/4',
    bpm: 80,
    notes: CHROMATIC.map((pitch, index) => `${pitch}2${index ? '' : `\\${dynamic}`} r4 |`).join(
      ' ',
    ),
  },
  named: CHROMATIC,
});

const SWELLS = ['e,', 'aes,', 'c', 'e', 'aes', "c'", "e'"];
const ATTACKS = ['bes,', 'f', 'bes', "d'"];
const B_FLAT_MAJOR = ['bes,', 'c', 'd', 'ees', 'f', 'g', 'a', 'bes', "c'", "d'", "ees'", "f'"];

/** Slow down and back over four seconds each way, then fast, at mf. */
const glide = ([top, bottom]: readonly [string, string]) =>
  String.raw`${top}1\glissando | ${bottom}1\glissando | ${top}4 r4 ${top}4\glissando ${bottom}4\glissando | ${top}4 r2. |`;
/** Fast down and back, about a second each way. */
const flick = ([top, bottom]: readonly [string, string]) =>
  String.raw`${top}4\glissando ${bottom}4\glissando ${top}4 r4 |`;

/** First position to seventh on one partial. */
const GLIDES = [
  ['bes,', 'e,'],
  ['f', 'b,'],
  ['bes', 'e'],
  ["d'", 'gis'],
  ["f'", 'b'],
] as const;

export const EXERCISES: readonly Exercise[] = [
  longTones('pp', 'soft'),
  longTones('mf', 'medium'),
  longTones('ff', 'loud'),
  {
    id: 'swells',
    title: 'Swells',
    how: () => 'From pp to ff and back to pp on each note, as smoothly as you can.',
    music: {
      bpm: 60,
      time: '3/4',
      notes: SWELLS.map(
        (pitch) => String.raw`${pitch}2.\pp\<~ | ${pitch}2.\ff\>~ | ${pitch}4\pp r2 |`,
      ).join(' '),
    },
  },
  {
    id: 'attacks',
    title: 'Attacks',
    how: () =>
      'Tongue every note. Play the whole exercise at p, then again at f, without stopping the recording.',
    music: {
      time: '4/4',
      bpm: 90,
      notes: ATTACKS.map(
        (pitch, index) =>
          String.raw`${pitch}4${index ? '' : String.raw`\p`} ${pitch} ${pitch} ${pitch} | ${pitch}8 ${pitch} ${pitch} ${pitch} ${pitch} ${pitch} ${pitch} ${pitch} | r1 |`,
      ).join(' '),
    },
  },
  {
    id: 'scales',
    title: 'Scales',
    how: () => 'Legato tonguing (a soft "doo"), mf: B♭ major, then chromatic.',
    music: {
      time: '4/4',
      bpm: 80,
      notes: [
        String.raw`\mf`,
        ...B_FLAT_MAJOR.map((pitch) => `${pitch}4--`),
        ...B_FLAT_MAJOR.slice(1, -1)
          .toReversed()
          .map((pitch) => `${pitch}4--`),
        'bes,2 | r1 |',
        ...CHROMATIC.map((pitch) => `${pitch}4--`),
        ...CHROMATIC.slice(1, -1)
          .toReversed()
          .map((pitch) => `${pitch}4--`),
        'e,2 |',
      ].join(' '),
    },
  },
  {
    id: 'lip-slurs',
    title: 'Lip slurs',
    how: () => 'Slur up and back down without moving the slide: first position, then second.',
    music: {
      time: '4/4',
      bpm: 60,
      notes: String.raw`bes,4\mf^"1st position"( f bes d' | f' d' bes f | bes,2) r2 | a,4^"2nd position"( e a cis' | e' cis' a e | a,2) r2 |`,
    },
  },
  {
    id: 'glissandi',
    title: 'Glissandi',
    how: () =>
      'Slide from 1st to 7th position and back on one partial: slowly (4 beats each way), then quickly. Then the quick ones again at f, then scoops into and falls off F3 and B♭3. Leave out the top pair if it is not comfortable.',
    music: {
      time: '4/4',
      bpm: 60,
      notes: [
        String.raw`\mf`,
        ...GLIDES.map(glide),
        String.raw`\f`,
        ...GLIDES.map(flick),
        String.raw`\mf \grace { ees8\glissando } f2^"scoop" r2 | \grace { aes8\glissando } bes2 r2 |`,
        String.raw`f2^"fall" \bendAfter #-4 r2 | bes2 \bendAfter #-4 r2 |`,
      ].join(' '),
    },
  },
  {
    id: 'free',
    title: 'Free playing',
    how: (voice) =>
      `About ${String(voice.freeMinutes)} min of tunes you know well, in mixed styles, sliding between notes wherever it comes naturally. No metronome. Not the test tunes.`,
  },
];

/** A training take's file, under `recordings/<voice>/`. */
const exerciseFile = (voice: Voice, index: number): string =>
  `${voice.id}_${String(index + 1).padStart(2, '0')}_${EXERCISES[index]?.id ?? ''}.flac`;

/** A test tune's file, under `recordings/test/`. */
const testFile = (voice: Voice, tune: Tune): string => `${voice.id}_${tune.id}.flac`;

/** Every file a complete set of recordings holds, relative to `recordings/`. */
export const SESSION_FILES: readonly string[] = SESSION_VOICES.flatMap((voice) => [
  ...EXERCISES.map((_, index) => `${voice.id}/${exerciseFile(voice, index)}`),
  ...TEST_TUNES.map((tune) => `test/${testFile(voice, tune)}`),
]);

// The booklet, in LilyPond.

const quote = (text: string) => JSON.stringify(text);
const paragraph = (text: string) => String.raw`\wordwrap-string ${quote(text)}`;
const fileBox = (folder: string, name: string) =>
  String.raw`\line { "Record as" \box \typewriter ${quote(name)} \italic ${quote(`in recordings/${folder}/`)} }`;

const staff = ({ time, bpm, notes }: Music, key = String.raw`c \major`, tempo = '') =>
  String.raw`\score {
  \new Staff {
    \override Glissando.thickness = 3
    \clef bass \key ${key} \time ${time} \tempo ${tempo ? `${quote(tempo)} ` : ''}4 = ${String(bpm)}
    ${notes}
    \bar "|."
  }
  \layout { indent = 0 }
}`;

function take(heading: string, folder: string, name: string, how: string, music?: string) {
  return String.raw`\markup \column {
  \vspace #1
  \line { \fontsize #2 \bold ${quote(heading)} }
  ${fileBox(folder, name)}
  ${paragraph(how)}
}
${music ?? String.raw`\markup \vspace #0`}`;
}

function voicePart(voice: Voice): string {
  const exercises = EXERCISES.map((exercise, index) =>
    take(
      `${String(index + 1)}. ${exercise.title}`,
      voice.id,
      exerciseFile(voice, index),
      exercise.how(voice),
      exercise.music && staff(exercise.music),
    ),
  );
  const tunes = TEST_TUNES.map((tune) =>
    take(
      `Test tune: ${tune.title}`,
      'test',
      testFile(voice, tune),
      `Play from this part with packages/library/parts/${tune.id}-click.wav in your headphones; it counts in one bar. Play the notes and slides as written.`,
      staff(
        { time: `${String(tune.beatsPerBar)}/4`, bpm: tune.bpm, notes: tune.music.trim() },
        tune.key,
        tune.character,
      ),
    ),
  );
  return String.raw`\bookpart {
  \header { title = ${quote(voice.name)} subtitle = ${quote(voice.id === 'open' ? 'No mute' : 'Keep the mute in for every take on these pages')} }
${[...exercises, ...tunes].join('\n')}
}`;
}

const BEFORE = [
  'Same room, mic position and gain for every take and every mute. Tape the mic stand and where you stand.',
  'Mic about 1 m from the bell, aimed about 30° off its centre.',
  'Set the gain once, so your loudest open ff peaks around −6 dBFS, and never touch it again. Mutes are meant to be quieter.',
  'Turn off all processing: noise suppression, auto gain, compression, EQ, reverb, normalisation.',
  'Record FLAC (or WAV, converted after), 48 kHz, 24-bit, mono.',
  'Tune to A = 440. Metronome and clicks in headphones only.',
  'Harmon: choose stem in or out, keep it that way, and note which.',
  'Stop for the day when your tone goes: tired tone in the recordings comes back out of the model.',
];

const EACH_TAKE = [
  'Start recording, wait 2 seconds, then play.',
  'Leave a second or two between notes and phrases, as written.',
  'After the last note, wait 2 seconds, then stop.',
  'Save the file under the name in the box. Tick it off on the list below.',
  'Play through small slips. For a big one, record the whole take again: never splice takes.',
];

/** One markup per bullet, so a bullet that wraps pushes the next one down. */
const bullets = (lines: readonly string[]) =>
  lines.map((line) => String.raw`\markup ${paragraph(`• ${line}`)}`).join('\n');

function runSheet(): string {
  const column = (voice: Voice) =>
    String.raw`\column {
      \bold ${quote(voice.name)}
      ${[
        ...EXERCISES.map((_, index) => exerciseFile(voice, index)),
        ...TEST_TUNES.map((tune) => `test/${testFile(voice, tune)}`),
      ]
        .map(
          (name) =>
            String.raw`\line { \box \transparent "X" \typewriter \fontsize #-2 ${quote(name)} }`,
        )
        .join('\n      ')}
    }`;
  return String.raw`\fill-line { ${SESSION_VOICES.map(column).join(' ')} }`;
}

/** The booklet without its fingerprint. */
function engraving(): string {
  return String.raw`\version "${LILYPOND_VERSION}"

#(set-global-staff-size 19)

\paper {
  #(set-paper-size "a4")
  markup-system-spacing.padding = #1
  score-markup-spacing.padding = #3
}

\header {
  title = "Recording session"
  subtitle = "Trombone Synth"
  tagline = ##f
}

\markup \line { \fontsize #2 \bold "Before you start" }
${bullets(BEFORE)}
\markup \line { \fontsize #2 \bold "Every take" }
${bullets(EACH_TAKE)}
\markup \vspace #0.5
\markup ${paragraph('Play the pages in order: every take open, then cup, then Harmon, with the test tunes at the end of each voice so each mute goes in once. All notes are concert pitch in bass clef; middle C is C4 and first-position B♭ is B♭2. About 10 minutes of playing open and 9 with each mute. Fill in recordings/notes.txt as you go.')}
\markup \line { \fontsize #2 \bold "Files" }
\markup ${runSheet()}

${SESSION_VOICES.map(voicePart).join('\n\n')}
`;
}

/** A fingerprint of the booklet, written into the PDF's keywords to show which source it came from. */
export const sessionFingerprint = (): string =>
  createHash('sha256').update(engraving()).digest('hex').slice(0, 16);

export function sessionBooklet(): string {
  return engraving().replace(
    '  tagline',
    `  keywords = "source ${sessionFingerprint()}"\n  tagline`,
  );
}
