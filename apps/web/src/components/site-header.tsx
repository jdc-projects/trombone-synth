import Link from 'next/link';

import { REPOSITORY } from '../lib/links';
import { TromboneMark } from './trombone-mark';

const LINK =
  'rounded-md px-1.5 py-1 text-sm whitespace-nowrap sm:px-2 font-medium text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

/** The app's name, and where to read about it. */
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md text-base font-semibold tracking-tight whitespace-nowrap sm:text-lg focus-visible:outline-2 focus-visible:outline-accent"
        >
          <TromboneMark className="size-6 shrink-0 text-accent sm:size-7" />
          Trombone Synth
        </Link>
        <nav aria-label="Site" className="flex items-center gap-1">
          <Link href="/blind-test" className={LINK}>
            Blind test
          </Link>
          <Link href="/how-it-works" className={LINK}>
            How it works
          </Link>
          <a href={REPOSITORY} className={LINK}>
            Source<span className="max-sm:hidden"> code</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
