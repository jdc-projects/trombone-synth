'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Render, RenderJob, VariantId, VoiceId } from '@trombone-synth/contracts';

import type { Choice } from './choice';
import { RenderRefused, renderAudioUrl, renderProgress, requestRender } from './renders';
import { fetchRender } from './sounds';

/** Where a model render has got to, for one melody in one voice and variant. */
export type ModelRenderState =
  | { stage: 'idle' }
  | { stage: 'preparing' }
  | { stage: 'refused'; message: string }
  | { stage: 'unprepared' }
  | { stage: 'untrained'; render: Render }
  | { stage: 'lost'; render: Render }
  | { stage: 'waiting'; render: Render; job: RenderJob }
  | { stage: 'failed'; render: Render; message: string }
  | { stage: 'fetching'; render: Render; job: RenderJob }
  | { stage: 'unplayable'; render: Render; job: RenderJob }
  | { stage: 'ready'; render: Render; job: RenderJob; audio: AudioBuffer };

const renderKey = (voice: VoiceId, variant: VariantId, choice: Choice) => [
  'render',
  voice,
  variant,
  choice.key,
];
const finished = (status: RenderJob['status']) => status === 'completed' || status === 'failed';

/**
 * A model's render of the melody: nothing until asked for, as every render runs on a paid GPU,
 * then its curves, progress and audio. Asked for once, it is kept, so coming back costs nothing.
 */
export function useModelRender(choice: Choice, voice: VoiceId, variant: VariantId, asked: boolean) {
  const client = useQueryClient();
  const key = renderKey(voice, variant, choice);
  const enabled = asked || client.getQueryData(key) !== undefined;

  const request = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => requestRender(choice, voice, variant, signal),
    enabled,
    // Never retried by itself: a render the API started before failing to answer would be paid
    // for twice.
    retry: false,
    staleTime: Infinity,
  });
  const job = request.data?.job ?? undefined;
  const progress = useQuery({
    queryKey: ['render-job', job?.id],
    queryFn: ({ signal }) => renderProgress(job?.id ?? '', signal),
    enabled: job !== undefined,
    initialData: job,
    // Stops once the render ends, or once its progress cannot be read (the API restarted).
    refetchInterval: ({ state }) =>
      state.status === 'error' || finished(state.data?.status ?? 'queued') ? false : 1000,
    retry: 2,
  });
  const completed = progress.data?.status === 'completed' ? progress.data : undefined;
  const audio = useQuery({
    queryKey: ['render-audio', completed?.id],
    queryFn: ({ signal }) => fetchRender(renderAudioUrl(completed?.id ?? ''), signal),
    enabled: completed !== undefined,
    retry: 1,
    staleTime: Infinity,
  });

  // Asks again, which starts a new render only if the last one failed: the API shares and caches
  // identical renders. Progress is read afresh, in case the API lost track of the last one.
  const retry = () => {
    void client.resetQueries({ queryKey: ['render-job', job?.id] });
    void client.resetQueries({ queryKey: ['render-audio', job?.id] });
    void request.refetch();
  };
  return { state: stateOf(enabled, request, progress, audio), retry };
}

interface Request {
  data?: Render;
  error: Error | null;
}
interface Progress {
  data?: RenderJob;
  isError: boolean;
}
interface Audio {
  data?: AudioBuffer;
  isError: boolean;
}

function stateOf(
  enabled: boolean,
  request: Request,
  progress: Progress,
  audio: Audio,
): ModelRenderState {
  if (!enabled) return { stage: 'idle' };
  const refusal = refusalOf(request.error);
  if (refusal) return refusal;
  return request.data ? renderState(request.data, progress, audio) : { stage: 'preparing' };
}

/** Why the API would not start the render, if it would not. */
function refusalOf(error: Error | null): ModelRenderState | undefined {
  if (error instanceof RenderRefused) return { stage: 'refused', message: error.message };
  return error ? { stage: 'unprepared' } : undefined;
}

function renderState(render: Render, progress: Progress, audio: Audio): ModelRenderState {
  if (!render.job) return { stage: 'untrained', render };
  if (progress.isError) return { stage: 'lost', render };
  return jobState(render, progress.data ?? render.job, audio);
}

function jobState(render: Render, job: RenderJob, audio: Audio): ModelRenderState {
  if (job.status === 'failed')
    return { stage: 'failed', render, message: job.error ?? 'unknown error' };
  if (job.status !== 'completed') return { stage: 'waiting', render, job };
  if (audio.isError) return { stage: 'unplayable', render, job };
  return audio.data
    ? { stage: 'ready', render, job, audio: audio.data }
    : { stage: 'fetching', render, job };
}
