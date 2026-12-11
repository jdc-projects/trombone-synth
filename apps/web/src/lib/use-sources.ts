'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { VariantId, VoiceId } from '@trombone-synth/contracts';
import { useState } from 'react';

import type { Readiness } from '../components/source-picker';
import type { Choice } from './choice';
import {
  browserReadiness,
  isTrained,
  modelOutputs,
  modelReadiness,
  problemWith,
  recordingReadiness,
  readyAudio,
  saveFor,
  statusText,
} from './listening';
import { useNotes, useVoices } from './melodies';
import { fetchRecording, recordingRequest } from './recording';
import {
  isModel,
  loadSoundBank,
  renderInBrowser,
  SoundBankError,
  SOURCES,
  voiceOf,
  type BrowserSource,
  type SourceId,
} from './sounds';
import { useModelRender } from './use-model-render';

/** A browser source's sound for the melody, made in the background as soon as it is chosen. */
function useBrowserSound(choice: Choice, source: BrowserSource) {
  const client = useQueryClient();
  const { data: melody } = useNotes(choice);
  return useQuery({
    queryKey: ['sound', source, choice.key],
    queryFn: ({ signal }) => {
      if (!melody) throw new Error('No melody');
      const soundBank = () =>
        client.fetchQuery({
          queryKey: ['sound-bank'],
          queryFn: ({ signal: bankSignal }) => loadSoundBank(bankSignal),
          staleTime: Infinity,
        });
      return renderInBrowser(melody, source, soundBank, signal);
    },
    enabled: melody !== undefined,
    retry: (failures, error) => !(error instanceof SoundBankError) && failures < 1,
    staleTime: Infinity,
  });
}

/**
 * The real recording of a test tune in a voice, fetched only once chosen, and moved to start with
 * the melody's first note.
 */
function useRecording(choice: Choice, voice: VoiceId, wanted: boolean) {
  const request = recordingRequest(choice, useNotes(choice).data);
  return useQuery({
    queryKey: ['recording', request?.melody, voice],
    queryFn: ({ signal }) => fetchRecording(request, voice, signal),
    enabled: wanted && request !== undefined,
    retry: 1,
    staleTime: Infinity,
  });
}

const NO_MODELS = {
  'pitch-reference': undefined,
  'sampled-trombone': undefined,
  recording: undefined,
} as const;

const modelKey = (voice: VoiceId, variant: VariantId) => `${voice}/${variant}`;

/** The voices and variants whose render has been asked for, and asking for the chosen model's. */
function useAsked(source: SourceId, voice: VoiceId, variant: VariantId) {
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const ask = () => {
    if (!isModel(source)) return;
    setAsked((before) => new Set([...before, modelKey(voiceOf(source, voice), variant)]));
  };
  return [asked, ask] as const;
}

/** A saved sound's name: the melody, then the source, or the voice and variant for a model. */
function fileStem(choice: Choice, source: SourceId, voice: VoiceId, variant: VariantId) {
  if (source === 'recording') return `${choice.name}-recording-${voice}`;
  if (!isModel(source)) return `${choice.name}-${source}`;
  const model = `${choice.name}-${voiceOf(source, voice)}`;
  return variant === 'default' ? model : `${model}-${variant}`;
}

/**
 * Every source's sound for one melody: the browser's made at once, the models' when already kept
 * or once asked for, as each new one is paid for. Also what the panel shows for the chosen source.
 */
export function useSources(
  choice: Choice,
  { source, voice, variant }: { source: SourceId; voice: VoiceId; variant: VariantId },
  recorded: readonly VoiceId[],
) {
  const notes = useNotes(choice);
  const { data: voices } = useVoices();
  const [asked, ask] = useAsked(source, voice, variant);

  const sounds = {
    'pitch-reference': useBrowserSound(choice, 'pitch-reference'),
    'sampled-trombone': useBrowserSound(choice, 'sampled-trombone'),
    recording: useRecording(choice, voice, source === 'recording' && recorded.includes(voice)),
  };
  const trained: Record<SourceId, boolean | undefined> = {
    'pitch-reference': undefined,
    'sampled-trombone': undefined,
    professional: isTrained(voices, 'professional', variant),
    mine: isTrained(voices, voice, variant),
    recording: undefined,
  };
  // A trained model's render already kept is found at once, as it costs nothing to hear.
  const models = {
    professional: useModelRender(
      choice,
      'professional',
      variant,
      asked.has(modelKey('professional', variant)),
      trained.professional === true,
    ),
    mine: useModelRender(
      choice,
      voice,
      variant,
      asked.has(modelKey(voice, variant)),
      trained.mine === true,
    ),
  };

  const readiness: Record<SourceId, Readiness> = {
    'pitch-reference': browserReadiness(sounds['pitch-reference'], notes.isError),
    'sampled-trombone': browserReadiness(sounds['sampled-trombone'], notes.isError),
    professional: modelReadiness(models.professional.state, trained.professional),
    mine: modelReadiness(models.mine.state, trained.mine),
    recording: recordingReadiness(sounds.recording, source === 'recording'),
  };
  const buffers: Record<SourceId, AudioBuffer | undefined> = {
    'pitch-reference': sounds['pitch-reference'].data,
    'sampled-trombone': sounds['sampled-trombone'].data,
    professional: readyAudio(models.professional.state),
    mine: readyAudio(models.mine.state),
    recording: sounds.recording.data,
  };

  const model = { ...NO_MODELS, ...models }[source];
  const { render, ready } = modelOutputs(model?.state);
  const buffer = buffers[source];
  const problem = problemWith(notes.isError, source, sounds);

  return {
    readiness,
    buffer,
    model,
    render,
    problem,
    trained: trained[source],
    save: saveFor(buffer, ready, fileStem(choice, source, voice, variant)),
    status: statusText({
      problem,
      melodyRead: notes.data !== undefined,
      title: choice.title,
      sourceLabel: SOURCES[source].label,
      playable: buffer !== undefined,
      isModel: model !== undefined,
      render,
      ready,
    }),
    ask,
  };
}
