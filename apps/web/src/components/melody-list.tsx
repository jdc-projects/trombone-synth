'use client';

import type { Melody, MelodyGroup, VariantId, VoiceId } from '@trombone-synth/contracts';
import { AudioLines } from 'lucide-react';
import { Radio, RadioGroup } from 'react-aria-components';

import { libraryChoice, useKeptMelodies, useMelodies, useNotes } from '../lib/melodies';
import { MiniRoll } from './piano-roll';

const GROUPS: Record<MelodyGroup, string> = {
  generated: 'Exercises',
  'public-domain': 'Tunes',
  test: 'Test tunes',
};

const formatDuration = (seconds: number) => `${String(Math.round(seconds))} s`;

/** A small picture of the melody's notes; nothing if it cannot be read. */
function Thumbnail({ melody }: Readonly<{ melody: Melody }>) {
  const { data: notes } = useNotes(libraryChoice(melody));
  return (
    <span className="block h-9 w-24 shrink-0 sm:w-28">
      {notes && <MiniRoll melody={notes} className="size-full" />}
    </span>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-label="Loading melodies…" className="grid gap-2">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="h-[3.75rem] animate-pulse rounded-xl bg-surface-muted motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

/** The model whose kept renders the list marks: its voice and variant, and its name. */
export interface MarkedModel {
  voice: VoiceId;
  variant: VariantId;
  name: string;
}

/** The library, grouped, one melody chosen at a time, those already rendered by `marked` marked. */
export function MelodyList({
  selected,
  onSelect,
  marked,
}: Readonly<{
  selected: string | undefined;
  onSelect: (melody: Melody) => void;
  marked: MarkedModel;
}>) {
  const { data: melodies, isError } = useMelodies();
  const { data: kept } = useKeptMelodies(marked.voice, marked.variant);
  const rendered = new Set(kept);

  if (isError) {
    return (
      <p role="alert" className="rounded-xl bg-danger-soft p-4 text-danger">
        Could not load the melodies.
      </p>
    );
  }
  if (!melodies) return <Skeleton />;

  const groups = Object.entries(GROUPS).flatMap(([group, label]) => {
    const members = melodies.filter((melody) => melody.group === group);
    return members.length > 0 ? [{ group, label, members }] : [];
  });

  return (
    <RadioGroup
      aria-labelledby="melody-heading"
      value={selected ?? null}
      onChange={(id) => {
        const melody = melodies.find((each) => each.id === id);
        if (melody) onSelect(melody);
      }}
      className="grid gap-5"
    >
      {groups.map(({ group, label, members }) => (
        <div key={group} role="group" aria-labelledby={`melodies-${group}`}>
          <h3
            id={`melodies-${group}`}
            className="mb-2 text-xs font-semibold tracking-wide text-ink-muted uppercase"
          >
            {label}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {members.map((melody) => (
              <Radio
                key={melody.id}
                value={melody.id}
                aria-label={`${melody.title} (${formatDuration(melody.durationSeconds)})${rendered.has(melody.id) ? `, already rendered by the ${marked.name}` : ''}`}
                className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 shadow-sm transition-colors outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-accent data-[hovered]:border-ink-muted data-[selected]:border-accent data-[selected]:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{melody.title}</span>
                  <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                    {formatDuration(melody.durationSeconds)}
                    {rendered.has(melody.id) && (
                      <span
                        title={`Already rendered by the ${marked.name}`}
                        className="inline-flex items-center gap-1 text-accent"
                      >
                        <AudioLines aria-hidden="true" className="size-3.5" />
                        Rendered
                      </span>
                    )}
                  </span>
                </span>
                <Thumbnail melody={melody} />
              </Radio>
            ))}
          </div>
        </div>
      ))}
    </RadioGroup>
  );
}
