'use client';

import { useQuery } from '@tanstack/react-query';
import type { Render, VoiceId } from '@trombone-synth/contracts';
import dynamic from 'next/dynamic';

import type { Choice } from '../lib/choice';
import { RenderRefused, requestRender } from '../lib/renders';

// The chart library is large, and only needed once a model source is chosen.
const CurvesChart = dynamic(() => import('./curves-chart').then(({ CurvesChart }) => CurvesChart), {
  ssr: false,
  loading: () => <p>Drawing the curves…</p>,
});

const notes = (count: number) => `${String(count)} ${count === 1 ? 'note' : 'notes'}`;

function notesMovedNotice({ notesMoved, notesClamped }: Render): string {
  if (notesMoved === 0 && notesClamped === 0) return 'Every note is within this voice’s range.';
  const moved =
    notesMoved === 0 ? [] : [`${notes(notesMoved)} moved by octaves to fit this voice’s range.`];
  const clamped =
    notesClamped === 0
      ? []
      : [
          `${notes(notesClamped)} ${notesMoved === 0 ? 'did not fit this voice’s range' : 'still did not fit'}, so held at its edge.`,
        ];
  return [...moved, ...clamped].join(' ');
}

/** What a model is sent for a melody: the notes moved and the curves. */
export function ModelRender({ choice, voice }: Readonly<{ choice: Choice; voice: VoiceId }>) {
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['render', voice, choice.key],
    queryFn: ({ signal }) => requestRender(choice, voice, signal),
    retry: (failures, failure) => !(failure instanceof RenderRefused) && failures < 1,
    staleTime: Infinity,
  });

  // One status region throughout, changing its text, so screen readers announce each change.
  const status = data
    ? notesMovedNotice(data)
    : !error && `Preparing ${choice.title} for the model…`;
  return (
    <div>
      <p role="status">{status}</p>
      {error instanceof RenderRefused && (
        <p role="alert">This melody cannot be rendered: {error.message}</p>
      )}
      {error && !(error instanceof RenderRefused) && (
        <>
          <p role="alert">Could not prepare this melody for the model.</p>
          <button type="button" onClick={() => void refetch()} aria-disabled={isFetching}>
            Try again
          </button>
        </>
      )}
      {data && (
        <>
          <p>The model’s audio plays here once it is trained and deployed.</p>
          <CurvesChart curves={data.curves} />
        </>
      )}
    </div>
  );
}
