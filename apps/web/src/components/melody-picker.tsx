'use client';

import { useQuery } from '@tanstack/react-query';
import { melodyListSchema, type Melody, type MelodyGroup } from '@trombone-synth/contracts';

const GROUPS: Record<MelodyGroup, string> = {
  generated: 'Exercises',
  'public-domain': 'Tunes',
  test: 'Test tunes',
};

async function fetchMelodies({ signal }: { signal: AbortSignal }): Promise<Melody[]> {
  const response = await fetch('/api/v1/melodies', { signal });
  if (!response.ok) throw new Error(`Melodies request failed: ${String(response.status)}`);
  return melodyListSchema.parse(await response.json()).melodies;
}

const formatDuration = (seconds: number) => `${String(Math.round(seconds))} s`;

export function MelodyPicker({
  selected,
  onSelect,
}: Readonly<{ selected: Melody | undefined; onSelect: (melody: Melody) => void }>) {
  const { data: melodies, isError } = useQuery({
    queryKey: ['melodies'],
    queryFn: fetchMelodies,
    retry: 1,
  });

  if (isError) return <p role="alert">Could not load the melodies.</p>;
  if (!melodies) return <p role="status">Loading melodies…</p>;

  const groups = Object.entries(GROUPS).flatMap(([group, label]) => {
    const members = melodies.filter((melody) => melody.group === group);
    return members.length > 0 ? [{ group, label, members }] : [];
  });

  return (
    <fieldset>
      <legend>Melody</legend>
      {groups.map(({ group, label, members }) => (
        <div key={group} role="group" aria-labelledby={`melodies-${group}`}>
          <h3 id={`melodies-${group}`}>{label}</h3>
          {members.map((melody) => (
            <div key={melody.id}>
              <label>
                <input
                  type="radio"
                  name="melody"
                  value={melody.id}
                  checked={selected?.id === melody.id}
                  aria-describedby={`melody-${melody.id}-source`}
                  onChange={() => {
                    onSelect(melody);
                  }}
                />
                {melody.title} ({formatDuration(melody.durationSeconds)})
              </label>
              <small id={`melody-${melody.id}-source`}>
                {melody.source}. Licence: {melody.licence}.
              </small>
            </div>
          ))}
        </div>
      ))}
    </fieldset>
  );
}
