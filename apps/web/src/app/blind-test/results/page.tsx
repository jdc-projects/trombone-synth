import type { Metadata } from 'next';
import Link from 'next/link';

import { BlindTestResults } from '../../../components/blind-test-results';

export const metadata: Metadata = { title: 'Blind test results' };

const LINK = 'font-medium text-accent underline underline-offset-2';

export default function BlindTestResultsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 pt-6 pb-12 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Blind test results
        </h1>
        <p className="mt-2 text-ink-muted">
          How often listeners would pick each source over the sampled trombone, from a fit over
          every vote (Bradley–Terry). Above 50 % means it sounds more like a real trombone to them;
          the likely range narrows as votes come in. Head to head counts the times it actually met
          the sampled trombone.
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          <Link href="/blind-test" className={LINK}>
            Take the test
          </Link>
        </p>
      </div>
      <BlindTestResults />
    </main>
  );
}
