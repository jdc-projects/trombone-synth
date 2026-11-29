'use client';

import { useQuery } from '@tanstack/react-query';
import { voiceListSchema, type Voice } from '@trombone-synth/contracts';

async function fetchVoices({ signal }: { signal: AbortSignal }): Promise<Voice[]> {
  const response = await fetch('/api/v1/voices', { signal });
  if (!response.ok) throw new Error(`Voices request failed: ${String(response.status)}`);
  return voiceListSchema.parse(await response.json()).voices;
}

export function VoiceList() {
  const { data: voices, isError } = useQuery({
    queryKey: ['voices'],
    queryFn: fetchVoices,
    retry: 1,
  });

  if (isError) return <p role="alert">Could not load the voices.</p>;
  if (!voices) return <p role="status">Loading voices…</p>;

  return (
    <section aria-labelledby="voices-heading">
      <h2 id="voices-heading">Voices</h2>
      <ul>
        {voices.map((voice) => (
          <li key={voice.id}>{voice.name}</li>
        ))}
      </ul>
    </section>
  );
}
