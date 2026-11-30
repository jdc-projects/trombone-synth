'use client';

import { useQuery } from '@tanstack/react-query';
import type { Render, RenderJob, VoiceId } from '@trombone-synth/contracts';
import dynamic from 'next/dynamic';

import type { Choice } from '../lib/choice';
import { RenderRefused, renderAudioUrl, renderProgress, requestRender } from '../lib/renders';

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

const STAGES: Record<Exclude<RenderJob['status'], 'completed' | 'failed'>, string> = {
  queued: 'Waiting for the model…',
  starting:
    'Starting the model’s server. It sleeps when nobody is using it, to keep costs down, so the first render after a quiet spell can take a minute or two.',
  running: 'The model is rendering…',
};

/** The model's audio: its progress, then play and download, or why it failed. */
function ModelAudio({ job, onRetry }: Readonly<{ job: RenderJob; onRetry: () => void }>) {
  const finished = (status: RenderJob['status']) => status === 'completed' || status === 'failed';
  const { data: current, isError } = useQuery({
    queryKey: ['render-job', job.id],
    queryFn: ({ signal }) => renderProgress(job.id, signal),
    initialData: job,
    // Stops once the render ends, or once its progress cannot be read (the API restarted).
    refetchInterval: ({ state }) =>
      state.status === 'error' || finished(state.data?.status ?? 'queued') ? false : 1000,
    retry: 2,
  });
  if (isError) {
    return (
      <>
        <p role="alert">Lost track of this render. Starting it again is free if it had finished.</p>
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </>
    );
  }
  if (current.status === 'completed') {
    const url = renderAudioUrl(current.id);
    return (
      <div>
        <p role="status">Rendered by {current.modelVersion}.</p>
        <audio controls src={url} aria-label="The model’s render" />
        <p>
          <a href={url} download="trombone.flac">
            Download the audio (FLAC)
          </a>
        </p>
      </div>
    );
  }
  if (current.status === 'failed') {
    return (
      <>
        <p role="alert">The model could not render this melody: {current.error}</p>
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </>
    );
  }
  // The stage is announced when it changes; the seconds tick silently beside it.
  return (
    <p>
      <span role="status">{STAGES[current.status]}</span>{' '}
      <span aria-hidden="true">({Math.round(current.elapsedSeconds).toString()} s)</span>
    </p>
  );
}

/** What a model is sent for a melody, the notes moved and the curves, and its audio. */
export function ModelRender({ choice, voice }: Readonly<{ choice: Choice; voice: VoiceId }>) {
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['render', voice, choice.key],
    queryFn: ({ signal }) => requestRender(choice, voice, signal),
    // Never retried by itself: a render the API started before failing to answer would be paid
    // for twice.
    retry: false,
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
          {data.job ? (
            <ModelAudio key={data.job.id} job={data.job} onRetry={() => void refetch()} />
          ) : (
            <p>The model’s audio plays here once it is trained and deployed.</p>
          )}
          <CurvesChart curves={data.curves} />
        </>
      )}
    </div>
  );
}
