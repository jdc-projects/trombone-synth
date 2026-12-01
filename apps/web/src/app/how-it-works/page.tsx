import type { Metadata } from 'next';
import Link from 'next/link';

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
      <p className="mt-8 text-ink-muted">
        The training process, results and costs will be written up here once the models are
        evaluated. Until then, the{' '}
        <a href={REPOSITORY} className="font-medium text-accent underline underline-offset-2">
          source code and its documentation
        </a>{' '}
        describe them.
      </p>
      <p className="mt-6">
        <Link href="/" className="font-medium text-accent underline underline-offset-2">
          Back to the melodies
        </Link>
      </p>
    </main>
  );
}
