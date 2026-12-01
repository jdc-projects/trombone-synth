'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { VoiceId } from '@trombone-synth/contracts';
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
import { fetchRecording } from './recording';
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
  const { data: melody } = useNotes(choice);
  const id = 'melody' in choice ? choice.melody : undefined;
  return useQuery({
    queryKey: ['recording', id, voice],
    queryFn: ({ signal }) => {
      if (!melody || !id) throw new Error('No melody');
      return fetchRecording(id, voice, melody.notes[0]?.start ?? 0, signal);
    },
    enabled: wanted && melody !== undefined && id !== undefined,
    retry: 1,
    staleTime: Infinity,
  });
}

const NO_MODELS = {
  'pitch-reference': undefined,
  'sampled-trombone': undefined,
  recording: undefined,
} as const;

/** The voices whose render has been asked for, and asking for the chosen model's. */
function useAsked(source: SourceId, voice: VoiceId) {
  const [asked, setAsked] = useState<ReadonlySet<VoiceId>>(new Set());
  const ask = () => {
    if (isModel(source)) setAsked((before) => new Set([...before, voiceOf(source, voice)]));
  };
  return [asked, ask] as const;
}

/** A saved sound's name: the melody, then the source, or the voice for a model. */
function fileStem(choice: Choice, source: SourceId, voice: VoiceId) {
  if (source === 'recording') return `${choice.name}-recording-${voice}`;
  return `${choice.name}-${isModel(source) ? voiceOf(source, voice) : source}`;
}

/**
 * Every source's sound for one melody: the browser's made at once, the models' only when asked
 * for, as each is paid for. Also what the panel shows for the chosen source.
 */
export function useSources(
  choice: Choice,
  source: SourceId,
  voice: VoiceId,
  recorded: readonly VoiceId[],
) {
  const notes = useNotes(choice);
  const { data: voices } = useVoices();
  const [asked, ask] = useAsked(source, voice);

  const sounds = {
    'pitch-reference': useBrowserSound(choice, 'pitch-reference'),
    'sampled-trombone': useBrowserSound(choice, 'sampled-trombone'),
    recording: useRecording(choice, voice, source === 'recording' && recorded.includes(voice)),
  };
  const models = {
    professional: useModelRender(choice, 'professional', asked.has('professional')),
    mine: useModelRender(choice, voice, asked.has(voice)),
  };
  const trained: Record<SourceId, boolean | undefined> = {
    'pitch-reference': undefined,
    'sampled-trombone': undefined,
    professional: isTrained(voices, 'professional'),
    mine: isTrained(voices, voice),
    recording: undefined,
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
    save: saveFor(buffer, ready, fileStem(choice, source, voice)),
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
