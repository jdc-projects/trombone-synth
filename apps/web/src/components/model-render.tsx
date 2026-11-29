'use client';

import { useQuery } from '@tanstack/react-query';
import type { Render, VoiceId } from '@trombone-synth/contracts';

import type { Choice } from '../lib/choice';
import { RenderRefused, requestRender } from '../lib/renders';
import { CurvesChart } from './curves-chart';

const notes = (count: number) => `${String(count)} ${count === 1 ? 'note' : 'notes'}`;

function notesMovedNotice({ notesMoved, notesClamped }: Render): string {
  const moved =
    notesMoved === 0
      ? 'Every note is within this voice’s range.'
      : `${notes(notesMoved)} moved by octaves to fit this voice’s range.`;
  const clamped =
    notesClamped === 0 ? '' : ` ${notes(notesClamped)} still did not fit, so held at its edge.`;
  return moved + clamped;
}

/** What a model is sent for a melody: the notes moved and the curves. */
export function ModelRender({ choice, voice }: Readonly<{ choice: Choice; voice: VoiceId }>) {
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['render', voice, choice.key],
    queryFn: ({ signal }) => requestRender(choice, voice, signal),
    retry: (failures, failure) => !(failure instanceof RenderRefused) && failures < 1,
    staleTime: Infinity,
  });

  if (error instanceof RenderRefused) {
    return <p role="alert">This melody cannot be rendered: {error.message}</p>;
  }
  if (error) {
    return (
      <div>
        <p role="alert">Could not prepare this melody for the model.</p>
        <button type="button" onClick={() => void refetch()} aria-disabled={isFetching}>
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <p role="status">Preparing {choice.title} for the model…</p>;
  return (
    <div>
      <p role="status">{notesMovedNotice(data)}</p>
      <p>The model’s audio plays here once it is trained and deployed.</p>
      <CurvesChart curves={data.curves} />
    </div>
  );
}
