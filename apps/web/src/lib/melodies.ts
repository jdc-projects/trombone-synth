'use client';

import { useQuery } from '@tanstack/react-query';
import { melodyListSchema, voiceListSchema, type Melody } from '@trombone-synth/contracts';
import { parseMelody } from '@trombone-synth/performance';

import { midiOf, type Choice } from './choice';

async function fetchMelodies({ signal }: { signal: AbortSignal }): Promise<Melody[]> {
  const response = await fetch('/api/v1/melodies', { signal });
  if (!response.ok) throw new Error(`Melodies request failed: ${String(response.status)}`);
  return melodyListSchema.parse(await response.json()).melodies;
}

export const useMelodies = () =>
  useQuery({ queryKey: ['melodies'], queryFn: fetchMelodies, retry: 1, staleTime: Infinity });

export const libraryChoice = (melody: Melody): Choice => ({
  key: `library:${melody.id}`,
  name: melody.id,
  title: melody.title,
  melody: melody.id,
});

/** The chosen melody's notes and bends, read from its MIDI file. */
export const useNotes = (choice: Choice | undefined) =>
  useQuery({
    queryKey: ['notes', choice?.key],
    queryFn: async ({ signal }) => {
      if (!choice) throw new Error('No melody chosen');
      return parseMelody(await midiOf(choice, signal));
    },
    enabled: choice !== undefined,
    retry: false,
    staleTime: Infinity,
  });

/** Which voices have a trained model deployed; unknown until the API answers. */
export const useVoices = () =>
  useQuery({
    queryKey: ['voices'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/v1/voices', { signal });
      if (!response.ok) throw new Error(`Voices request failed: ${String(response.status)}`);
      return voiceListSchema.parse(await response.json()).voices;
    },
    retry: 1,
    staleTime: 60_000,
  });
