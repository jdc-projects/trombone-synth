import {
  DEFAULT_VARIANT,
  type DeployedVoice,
  type Render,
  type RenderJob,
  type VariantId,
  type VoiceId,
} from '@trombone-synth/contracts';

import type { Readiness } from '../components/source-picker';
import { renderAudioUrl } from './renders';
import { downloadWav, SoundBankError, type BrowserSource, type SourceId } from './sounds';
import type { ModelRenderState } from './use-model-render';

/*
 * What the listening panel shows, worked out from where each source has got to. Kept apart from
 * the components so each rule is small and tested on its own.
 */

/** A browser source's sound, as its query has it. */
interface BrowserSound {
  data?: AudioBuffer;
  isError: boolean;
  error: Error | null;
}

/** How to save the current sound: made in the browser, or the model's own file. */
export type Save = { onSave: () => void } | { href: string; fileName: string } | undefined;

export const browserReadiness = (sound: BrowserSound, melodyFailed: boolean): Readiness => {
  if (sound.data) return 'ready';
  return sound.isError || melodyFailed ? 'failed' : 'working';
};

/** The recording's tab: fetched only once chosen. */
export const recordingReadiness = (sound: BrowserSound, chosen: boolean): Readiness => {
  if (sound.data) return 'ready';
  if (sound.isError) return 'failed';
  return chosen ? 'working' : 'recorded';
};

const MODEL_READINESS: Record<Exclude<ModelRenderState['stage'], 'idle'>, Readiness> = {
  ready: 'ready',
  untrained: 'untrained',
  preparing: 'working',
  fetching: 'working',
  waiting: 'rendering',
  refused: 'failed',
  unprepared: 'failed',
  lost: 'failed',
  failed: 'failed',
  unplayable: 'failed',
};

/** A model source's tab: not asked for yet, or how far its render has got. */
export const modelReadiness = (
  state: ModelRenderState,
  trained: boolean | undefined,
): Readiness => {
  if (state.stage !== 'idle') return MODEL_READINESS[state.stage];
  return trained === false ? 'untrained' : 'idle';
};

/** Whether a voice has a deployed model, or nothing while the API has not said. */
/** Whether the voice has this variant of its model deployed; undefined until that is known. */
export function isTrained(
  voices: DeployedVoice[] | undefined,
  voice: VoiceId,
  variant: VariantId = DEFAULT_VARIANT,
) {
  const deployed = voices?.find(({ id }) => id === voice);
  return deployed && deployed.variants.some(({ id }) => id === variant);
}

export const readyAudio = (state: ModelRenderState) =>
  state.stage === 'ready' ? state.audio : undefined;

/** How the current sound is saved, named after the melody and the source or voice. */
export function saveFor(
  buffer: AudioBuffer | undefined,
  ready: RenderJob | undefined,
  name: string,
): Save {
  if (!buffer) return undefined;
  if (ready) return { href: renderAudioUrl(ready.id), fileName: `${name}.flac` };
  return {
    onSave: () => {
      downloadWav(buffer, `${name}.wav`);
    },
  };
}

/** What stops a browser source playing, if anything. */
export function problemWith(
  melodyFailed: boolean,
  source: SourceId,
  sounds: Record<BrowserSource | 'recording', BrowserSound>,
): string | undefined {
  if (melodyFailed) return 'Could not read this melody.';
  const sound = source in sounds ? sounds[source as BrowserSource | 'recording'] : undefined;
  if (!sound?.isError) return undefined;
  if (source === 'recording') return 'Could not load the recording.';
  return sound.error instanceof SoundBankError
    ? 'Could not load the sampled trombone.'
    : 'Could not prepare this sound.';
}

const notesMoved = (count: number) => `${String(count)} ${count === 1 ? 'note' : 'notes'}`;

/** Which notes the model was given somewhere other than written, to fit the voice's range. */
export function notesMovedNotice({ notesMoved: moved, notesClamped: clamped }: Render): string {
  if (moved === 0 && clamped === 0) return 'Every note is within this voice’s range.';
  const movedText =
    moved === 0 ? [] : [`${notesMoved(moved)} moved by octaves to fit this voice’s range.`];
  const clampedText =
    clamped === 0
      ? []
      : [
          `${notesMoved(clamped)} ${moved === 0 ? 'did not fit this voice’s range' : 'still did not fit'}, so held at its edge.`,
        ];
  return [...movedText, ...clampedText].join(' ');
}

interface StatusInputs {
  problem: string | undefined;
  melodyRead: boolean;
  title: string;
  sourceLabel: string;
  playable: boolean;
  isModel: boolean;
  render: Render | undefined;
  ready: RenderJob | undefined;
}

const renderText = (render: Render, ready: RenderJob | undefined) =>
  ready
    ? `${notesMovedNotice(render)} Rendered by ${ready.modelVersion ?? 'the model'}.`
    : notesMovedNotice(render);

function soundText({ render, ready, playable, isModel, sourceLabel }: StatusInputs): string {
  if (render) return renderText(render, ready);
  return playable || isModel ? '' : `Preparing the ${sourceLabel.toLowerCase()}…`;
}

/** The panel's one status line, announced to screen readers as it changes. */
export function statusText(inputs: StatusInputs): string {
  if (inputs.problem) return '';
  if (!inputs.melodyRead) return `Preparing ${inputs.title}…`;
  return soundText(inputs);
}

/** What the chosen model has produced so far: its curves, and its finished job. */
export function modelOutputs(state: ModelRenderState | undefined) {
  return {
    render: state && 'render' in state ? state.render : undefined,
    ready: state?.stage === 'ready' ? state.job : undefined,
  };
}
