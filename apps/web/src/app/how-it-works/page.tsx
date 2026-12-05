import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import evaluation from '../../content/evaluation.json';
import { measures, noiseBetweenRuns, type VariantRow } from '../../lib/variant-results';
import { REPOSITORY } from '../../lib/links';

export const metadata: Metadata = { title: 'How it works' };

const STEPS = [
  {
    title: 'MIDI becomes curves',
    body: 'The melody is turned into two curves, 250 times a second: the pitch, following every slide, and the loudness. Notes outside a voice’s range are moved by octaves to fit.',
  },
  {
    title: 'A model plays the curves',
    body: 'A small neural network reads the curves and drives a bank of harmonic oscillators and filtered noise, then a learned room response, as in DDSP. It learned how a trombone’s tone changes with pitch and loudness from recordings.',
  },
  {
    title: 'On a GPU, only when asked',
    body: 'The models run on a Runpod serverless GPU endpoint that sleeps when nobody is using it, so the first render after a quiet spell waits for it to start.',
  },
] as const;

const NAMES: Record<string, string> = {
  sampled: 'Sampled',
  professional: 'Professional',
  open: 'Open',
  cup: 'Cup',
  harmon: 'Harmon',
};
const TUNES: Record<string, string> = { 'low-tide': 'Low Tide', clockwork: 'Clockwork' };
const MODELS: Record<string, string> = { professional: 'Professional', mine: 'Mine' };
const MODEL_NAMES: Record<string, string> = {
  professional: 'Professional model',
  mine: 'My model',
};
const VARIANT_NAMES: Record<string, string> = {
  default: 'Default',
  longer: 'Longer',
  larger: 'Larger',
  'larger-longer': 'Larger and longer',
  'second-seed': 'Default, second seed',
};

/** The spend so far, read from the Runpod balance: written by hand, so dated. */
const SPENT = { usd: 9.28, on: '3 December 2026' };

const number = (value: number | null) => (value === null ? 'n/a' : value.toFixed(2));
const spread = ({ median, p90 }: { median: number | null; p90: number | null }) =>
  `${number(median)} (${number(p90)})`;
const dollars = (value: number) => `$${value.toFixed(2)}`;

const LINK = 'font-medium text-accent underline underline-offset-2';

/** The app with a test tune chosen and a source playing in one of my voices. */
const listen = (melody: string, source: 'recording' | 'mine', voice: string) =>
  `/?${new URLSearchParams({ melody, source, ...(voice === 'open' ? {} : { voice }) }).toString()}`;

function Section({
  id,
  title,
  children,
}: Readonly<{ id: string; title: string; children: ReactNode }>) {
  return (
    <section aria-labelledby={id} className="mt-10 grid gap-4">
      <h2 id={id} className="text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Table({
  caption,
  header,
  rows,
}: Readonly<{ caption: string; header: string[]; rows: { key: string; cells: ReactNode[] }[] }>) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface">
      {/* Shown above the scrolling table, so a narrow screen keeps it in view. */}
      <p aria-hidden="true" className="px-3 pt-3 text-sm text-ink-muted">
        {caption}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums [&_td]:px-3 [&_td]:py-1.5 [&_th]:px-3 [&_th]:py-1.5">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line">
              {header.map((cell) => (
                <th key={cell} scope="col" className="font-medium">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells: [first, ...rest] }) => (
              <tr key={key}>
                <th scope="row" className="font-normal">
                  {first}
                </th>
                {rest.map((cell, column) => (
                  <td key={header[column + 1]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const {
  training,
  midiAgainstRecordings,
  professionalAgainstOpen,
  resynthesis,
  variants,
  definitions,
} = evaluation;
/** Every released run, model by model, default first. */
const runs = Object.entries(training).flatMap(([model, byVariant]) =>
  Object.entries(byVariant).map(([variant, run]) => ({ model, variant, run })),
);
const trainingCost = runs.reduce((total, { run }) => total + run.costUsd, 0);

function Training() {
  return (
    <Section id="training" title="Training">
      <p>
        Each model is trained from scratch on a Runpod GPU pod that clones the repository at one
        commit, prepares the data, trains, publishes the weights and metrics as a GitHub release and
        then terminates itself. A short smoke run on a cheap GPU goes first to catch mistakes before
        a full run pays for them. The app serves the release named in the repository’s lockfile.
      </p>
      <p>
        The training data is cut into one-second excerpts. For each, the pitch curve is tracked with
        pYIN and the loudness is measured, exactly as the app computes them from MIDI. The network
        learns to turn those curves back into the original audio, scored on how close the spectra
        are at six resolutions.
      </p>
      <p>
        Each model is trained in four variants, so the network’s size and the length of training can
        be judged apart: the default, trained three times as long, a larger network, and both. A
        fifth run repeats the default from another random seed. The app never offers it: it shows
        how much two runs of the same settings differ, which any other difference has to beat.
      </p>
      <Table
        caption="Every released model’s training run."
        header={['Model', 'Variant', 'Network', 'Steps', 'GPU', 'Training', 'Cost']}
        rows={runs.map(({ model, variant, run }) => ({
          key: `${model}-${variant}`,
          cells: [
            MODELS[model] ?? model,
            VARIANT_NAMES[variant] ?? variant,
            `${String(run.layers)} × ${String(run.hidden)}, GRU ${String(run.recurrent)}`,
            `${run.steps.toLocaleString('en-GB')} × ${String(run.batch)}`,
            run.hardware.replace('NVIDIA GeForce ', ''),
            `${run.trainingMinutes.toFixed(0)} min (pod ${run.podMinutes.toFixed(0)} min)`,
            dollars(run.costUsd),
          ],
        }))}
      />
    </Section>
  );
}

function Models() {
  return (
    <Section id="models" title="Two models">
      <p>
        <strong className="font-medium">My model</strong> learned from about 28 minutes of me
        playing: long tones, swells, attacks, scales, lip slurs, glissandi and free playing, open
        and in a cup and a Harmon mute. One network plays all three, told which voice to use.
      </p>
      <p>
        <strong className="font-medium">The professional model</strong> learned from about 10
        minutes of free samples by a professional player: single notes, each played on its own. It
        is there to show what the training data does, not to compare me with a professional.
        Isolated notes never move from one pitch to the next, so it has seen no slides or legato,
        and it should be weaker exactly where a trombone is most expressive. Its recordings also
        come from a different room and microphone from mine.
      </p>
    </Section>
  );
}

function Results() {
  const moving = professionalAgainstOpen.models;
  return (
    <Section id="results" title="Results">
      <ul className="grid list-disc gap-2 pl-5">
        <li>
          <strong className="font-medium">My model sounds most like me.</strong> Against my own
          recordings of the two test tunes, which no model trained on, the matching voice of my
          model is the closest source every time. It learned my room and microphone as well as my
          playing, so this is not a fair contest of players.
        </li>
        <li>
          <strong className="font-medium">The professional model is weaker on slides,</strong> as
          expected. Both hold steady pitches equally well, but while the pitch moves, one frame in
          ten of the professional model’s is off by more than a semitone.
        </li>
        <li>
          <strong className="font-medium">Small, and measured rather than heard:</strong> two tunes,
          one player, and distances between spectra, so listen for yourself.
        </li>
        <li>
          <strong className="font-medium">A blind test asks people instead.</strong> In the{' '}
          <Link href="/blind-test" className={LINK}>
            blind test
          </Link>
          , you hear two clips of the same passage, from the sampled trombone and every variant of
          the professional model and my open voice, and pick the one more like a real trombone
          without knowing which is which. The{' '}
          <Link href="/blind-test/results" className={LINK}>
            results
          </Link>{' '}
          rank every source by its chance of being picked over the sampled trombone, live from the
          votes.
        </li>
      </ul>
      <p>Hear each test tune as I recorded it and as my model plays its MIDI:</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {Object.entries(TUNES).flatMap(([melody, title]) =>
          ['open', 'cup', 'harmon'].map((voice) => (
            <li
              key={`${melody}-${voice}`}
              className="rounded-xl border border-line bg-surface px-4 py-3"
            >
              {title}, {voice === 'harmon' ? 'Harmon' : voice}:{' '}
              <Link href={listen(melody, 'recording', voice)} className={LINK}>
                recording
              </Link>{' '}
              ·{' '}
              <Link href={listen(melody, 'mine', voice)} className={LINK}>
                my model
              </Link>
            </li>
          )),
        )}
      </ul>
      <p className="text-sm text-ink-muted">
        Switch sources while it plays to compare them at the same point. A model render may wait for
        the GPU to start.
      </p>
      <Table
        caption="Spectral distance (dB) from each MIDI render to my recording; lower is closer."
        header={[
          'Tune',
          'Recorded in',
          ...Object.keys(midiAgainstRecordings[0]?.spectralDistanceDb ?? {}).map(
            (source) => NAMES[source] ?? source,
          ),
        ]}
        rows={midiAgainstRecordings.map(({ melody, voice, spectralDistanceDb }) => {
          const values = Object.values(spectralDistanceDb);
          const best = Math.min(...values.filter((value) => value !== null));
          return {
            key: `${melody}-${voice}`,
            cells: [
              TUNES[melody] ?? melody,
              NAMES[voice] ?? voice,
              ...values.map((value) =>
                value === best ? <strong key="best">{number(value)}</strong> : number(value),
              ),
            ],
          };
        })}
      />
      <Table
        caption="Error between the curves asked for and those heard in the render, over every library melody: median (90th percentile)."
        header={['Model', 'Pitch, held (cents)', 'Pitch, moving (cents)', 'Loudness (dB)']}
        rows={moving.map((row) => ({
          key: row.voice,
          cells: [
            NAMES[row.voice] ?? row.voice,
            spread(row.pitchErrorHeldCents),
            spread(row.pitchErrorMovingCents),
            spread(row.loudnessErrorDb),
          ],
        }))}
      />
      <Table
        caption="Resynthesis: curves taken from audio no model trained on, played back and compared with it."
        header={['Voice', 'Audio', 'Seconds', 'Spectral (dB)', 'Loudness (dB)']}
        rows={resynthesis.map((row) => ({
          key: `${row.voice}-${row.set}`,
          cells: [
            NAMES[row.voice] ?? row.voice,
            row.set,
            row.seconds.toFixed(1),
            number(row.spectralDistanceDb),
            spread(row.loudnessErrorDb),
          ],
        }))}
      />
      <details className="text-sm">
        <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-accent">
          What the measures mean
        </summary>
        <dl className="mt-2 grid gap-2 text-ink-muted">
          {Object.entries(definitions).map(([term, meaning]) => (
            <div key={term}>
              <dt className="inline font-medium text-ink">{term}: </dt>
              <dd className="inline">{meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
      <p className="text-sm text-ink-muted">
        From {evaluation.models.professional.default} and {evaluation.models.mine.default}, and
        their variants. Every table, with more detail, is in the{' '}
        <a href={`${REPOSITORY}#results`} className={LINK}>
          README
        </a>
        .
      </p>
    </Section>
  );
}

/** One model's variants on each measure, with the noise between runs beneath. */
function VariantTable({ model, rows }: { model: string; rows: VariantRow[] }) {
  const names = rows[0] ? Object.keys(measures(rows[0])) : [];
  const noise = noiseBetweenRuns(rows);
  return (
    <div className="grid gap-2">
      <Table
        caption={`${MODEL_NAMES[model] ?? model}: spectral distance (dB) of each variant, lower is closer.`}
        header={['Variant', ...names]}
        rows={rows.map((row) => ({
          key: row.variant,
          cells: [
            VARIANT_NAMES[row.variant] ?? row.variant,
            ...Object.values(measures(row)).map(number),
          ],
        }))}
      />
      {noise && (
        <p className="text-sm text-ink-muted">
          Noise between runs, the second seed’s gap from the default:{' '}
          {Object.entries(noise)
            .map(([name, gap]) => `${number(gap)} dB on ${name}`)
            .join(', ')}
          .
        </p>
      )}
    </div>
  );
}

function Variants() {
  return (
    <Section id="variants" title="Variants: size and training length">
      <ul className="grid list-disc gap-2 pl-5">
        <li>
          <strong className="font-medium">
            Longer training makes the professional model resynthesise better,
          </strong>{' '}
          bringing it 0.8 dB closer to audio it never trained on, eight times the gap between two
          runs of the default. Yet its MIDI renders land a little further from my recordings: it
          plays its own player’s notes more faithfully, not mine. My model gains nothing from it:
          its resynthesis is a little further off, as if the extra steps learn my 28 minutes of
          playing too closely.
        </li>
        <li>
          <strong className="font-medium">A larger network helps neither.</strong> At the default
          length it is worse for the professional model and no better for mine; given three times
          the steps, it only edges past the default in resynthesis. Both larger variants of my model
          are a little further from my recordings of the test tunes, by about twice the gap between
          runs.
        </li>
        <li>
          <strong className="font-medium">Treat small gaps with care.</strong> The noise between
          runs comes from a single pair of runs, which also differ a little in training code and,
          for my model, GPU, so a difference of twice it is a hint, not a finding. Choose Size and
          Training beside the voice in the app to hear them for yourself.
        </li>
      </ul>
      {Object.entries(variants).map(([model, rows]) => (
        <VariantTable key={model} model={model} rows={rows} />
      ))}
    </Section>
  );
}

function Cost() {
  return (
    <Section id="cost" title="Cost">
      <p>
        Training every released model, ten runs in all, cost {dollars(trainingCost)} in GPU time.
        Everything on Runpod so far, including development runs and serving the app, came to{' '}
        {dollars(SPENT.usd)} by {SPENT.on}, of a $200 budget. The GPU endpoint has no workers
        running while idle, and the app limits how fast anyone can render and keeps every render it
        makes, so a melody already played in a voice costs nothing again.
      </p>
    </Section>
  );
}

export default function HowItWorks() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">How it works</h1>
      <p className="mt-3 text-lg text-ink-muted">
        Trombone Synth turns a MIDI melody into trombone audio with models trained on real playing.
      </p>
      <ol className="mt-8 grid gap-4">
        {STEPS.map(({ title, body }, index) => (
          <li key={title} className="flex gap-4 rounded-xl border border-line bg-surface p-5">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
            >
              {index + 1}
            </span>
            <div>
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-1 text-ink-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <Models />
      <Training />
      <Results />
      <Variants />
      <Cost />
      <p className="mt-10">
        The{' '}
        <a href={REPOSITORY} className={LINK}>
          source code and its documentation
        </a>{' '}
        cover every part in more depth.{' '}
        <Link href="/" className={LINK}>
          Back to the melodies
        </Link>
      </p>
    </main>
  );
}
