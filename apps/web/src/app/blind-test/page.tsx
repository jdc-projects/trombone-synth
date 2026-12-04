import type { Metadata } from 'next';
import Link from 'next/link';

import { BlindTest } from '../../components/blind-test';

export const metadata: Metadata = { title: 'Blind test' };

const LINK = 'font-medium text-accent underline underline-offset-2';

export default function BlindTestPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-6 pb-12 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Which sounds more like a real trombone?
        </h1>
        <p className="mt-2 text-ink-muted">
          Each pair is two clips of the same passage, played by different sources: the sampled
          trombone or one of the trained models. Listen to both, pick the more realistic, and you
          are told what each was.
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          Only totals are kept: how often each source was picked over each other. Nothing about you
          or your vote is stored.{' '}
          <Link href="/blind-test/results" className={LINK}>
            See the results so far
          </Link>
          .
        </p>
      </div>
      <BlindTest />
    </main>
  );
}
