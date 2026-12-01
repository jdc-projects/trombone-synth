'use client';

import { usePosition, useTransportState } from '../lib/use-transport';
import { Clock, PlayButton } from './transport-bar';

function Progress() {
  const position = usePosition();
  const { duration } = useTransportState();
  const share = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-line">
      <span className="block h-full bg-accent" style={{ width: `${String(share * 100)}%` }} />
    </span>
  );
}

/**
 * On narrow screens, a player docked to the foot of the screen while the main one is scrolled out
 * of view, so the sound can always be stopped and started.
 */
export function DockedPlayer({
  title,
  source,
  hidden,
}: Readonly<{ title: string; source: string; hidden: boolean }>) {
  return (
    <section
      aria-label="Docked player"
      hidden={hidden}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_0_0/0.08)] backdrop-blur lg:hidden"
    >
      <Progress />
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <PlayButton size="small" />
        <button
          type="button"
          onClick={() => {
            const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            document
              .getElementById('listen-heading')
              ?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
          }}
          className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="sr-only">Show the player: </span>
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-ink-muted">{source}</span>
        </button>
        <Clock />
      </div>
    </section>
  );
}
