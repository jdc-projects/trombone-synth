'use client';

import type { RenderJob } from '@trombone-synth/contracts';
import { CircleAlert, Cpu, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

import type { ModelRenderState } from '../lib/use-model-render';
import { Button, Spinner } from './ui';

const STEPS = [
  { status: 'queued', label: 'Queued' },
  { status: 'starting', label: 'Starting the GPU' },
  { status: 'running', label: 'Rendering' },
] as const satisfies readonly { status: RenderJob['status']; label: string }[];

/** The render's stages, the current one marked, with how long it has taken so far. */
function Progress({ job }: Readonly<{ job: RenderJob }>) {
  const current = STEPS.findIndex(({ status }) => status === job.status);
  return (
    <div className="w-full max-w-sm">
      <ol className="flex items-center gap-2 text-xs">
        {STEPS.map(({ status, label }, index) => (
          <li
            key={status}
            aria-current={index === current ? 'step' : undefined}
            className={`flex flex-1 flex-col gap-1.5 ${index <= current ? 'text-ink' : 'text-ink-muted'}`}
          >
            <span
              aria-hidden="true"
              className={`h-1 rounded-full ${index < current ? 'bg-accent' : index === current ? 'animate-pulse bg-accent motion-reduce:animate-none' : 'bg-line'}`}
            />
            {label}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-ink-muted">
        <span aria-hidden="true">{Math.round(job.elapsedSeconds).toString()} s. </span>
        {job.status === 'starting'
          ? 'The GPU sleeps when nobody is using it, to keep costs down, so the first render after a quiet spell can take a minute or two.'
          : 'Usually a few seconds.'}
      </p>
    </div>
  );
}

function Panel({
  icon,
  title,
  children,
  alert = false,
}: Readonly<{ icon: ReactNode; title: string; children?: ReactNode; alert?: boolean }>) {
  return (
    <div className="flex max-w-md flex-col items-center gap-3 text-center">
      <span
        aria-hidden="true"
        className={`flex size-10 items-center justify-center rounded-full ${alert ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent'}`}
      >
        {icon}
      </span>
      <p role={alert ? 'alert' : undefined} className="font-medium text-balance">
        {title}
      </p>
      {children}
    </div>
  );
}

interface StageProps {
  state: ModelRenderState;
  model: string;
  /** Whether the voice has a deployed model, when known. */
  trained: boolean | undefined;
  onRender: () => void;
  onRetry: () => void;
}

/**
 * What a model source shows over the piano roll until its sound is ready: the offer to render,
 * progress, or what went wrong and a retry.
 */
export function ModelStage(props: Readonly<StageProps>) {
  if (props.state.stage === 'ready') return null;
  return (
    <div className="relative flex items-center justify-center rounded-xl bg-surface/85 p-4 backdrop-blur-sm">
      <StageContent {...props} />
    </div>
  );
}

type Stage = ModelRenderState['stage'];
type ViewProps<S extends Stage> = Omit<StageProps, 'state'> & {
  state: Extract<ModelRenderState, { stage: S }>;
};
type View<S extends Stage> = (props: ViewProps<S>) => ReactNode;

/** A stage that went wrong: what happened, and a retry unless asking again cannot help. */
function Problem({ title, onRetry }: Readonly<{ title: string; onRetry?: () => void }>) {
  return (
    <Panel alert icon={<CircleAlert className="size-5" />} title={title}>
      {onRetry && (
        <Button variant="secondary" onPress={onRetry}>
          Try again
        </Button>
      )}
    </Panel>
  );
}

function Working({ title }: Readonly<{ title: string }>) {
  return <Panel icon={<Spinner />} title={title} />;
}

function Offer({ model, trained, onRender }: ViewProps<'idle'>) {
  if (trained === false) {
    return (
      <Panel icon={<Cpu className="size-5" />} title={`The ${model} isn’t trained yet.`}>
        <p className="text-sm text-ink-muted">
          You can still see the pitch and loudness it would be given.
        </p>
        <Button variant="secondary" onPress={onRender}>
          Show what it would hear
        </Button>
      </Panel>
    );
  }
  return (
    <Panel icon={<Sparkles className="size-5" />} title={`Hear this melody on the ${model}`}>
      <p className="text-sm text-ink-muted">
        It renders on a GPU: a few seconds, or a minute or two if the GPU has been asleep.
      </p>
      <Button variant="primary" onPress={onRender}>
        <Sparkles aria-hidden="true" className="size-4" />
        Render
      </Button>
    </Panel>
  );
}

const VIEWS: { [S in Stage]: View<S> } = {
  idle: Offer,
  checking: () => <Working title="Checking for a saved render…" />,
  preparing: () => <Working title="Preparing the melody for the model…" />,
  waiting: ({ state }) => (
    <Panel icon={<Spinner />} title="Rendering on a GPU…">
      <Progress job={state.job} />
    </Panel>
  ),
  fetching: () => <Working title="Fetching the audio…" />,
  untrained: ({ model }) => (
    <Panel icon={<Cpu className="size-5" />} title={`The ${model} isn’t trained yet.`}>
      <p className="text-sm text-ink-muted">
        There’s no audio, but “What the model hears” below shows what it would be given.
      </p>
    </Panel>
  ),
  refused: ({ state }) => <Problem title={`This melody cannot be rendered: ${state.message}`} />,
  unprepared: ({ onRetry }) => (
    <Problem title="Could not prepare this melody for the model." onRetry={onRetry} />
  ),
  lost: ({ onRetry }) => (
    <Problem
      title="Lost track of this render. Starting it again is free if it had finished."
      onRetry={onRetry}
    />
  ),
  failed: ({ state, onRetry }) => (
    <Problem title={`The model could not render this melody: ${state.message}`} onRetry={onRetry} />
  ),
  unplayable: ({ onRetry }) => (
    <Problem title="Could not fetch the model’s audio." onRetry={onRetry} />
  ),
  ready: () => null,
};

function StageContent(props: Readonly<StageProps>) {
  // Each stage's view takes that stage's state, which TypeScript cannot follow through the lookup.
  const View = VIEWS[props.state.stage] as (props: StageProps) => ReactNode;
  return <View {...props} />;
}
