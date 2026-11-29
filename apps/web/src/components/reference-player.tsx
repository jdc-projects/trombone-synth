'use client';

import { useQuery } from '@tanstack/react-query';
import type { Melody } from '@trombone-synth/contracts';
import { parseMelody, referenceTone, type Tone } from '@trombone-synth/performance';
import { useEffect, useRef, useState } from 'react';

import { downloadWav, scheduleTone } from '../lib/reference-audio';

async function fetchTone(id: string, signal: AbortSignal): Promise<Tone> {
  const response = await fetch(`/api/v1/melodies/${encodeURIComponent(id)}/midi`, { signal });
  if (!response.ok) throw new Error(`MIDI request failed: ${String(response.status)}`);
  return referenceTone(parseMelody(new Uint8Array(await response.arrayBuffer())));
}

/** Play or download the pitch reference: a sine following the melody's notes and bends. */
export function ReferencePlayer({ melody }: Readonly<{ melody: Melody }>) {
  const { data: tone, isError } = useQuery({
    queryKey: ['tone', melody.id],
    queryFn: ({ signal }) => fetchTone(melody.id, signal),
    retry: 1,
    staleTime: Infinity,
  });

  if (isError) return <p role="alert">Could not read this melody.</p>;
  if (!tone) return <p role="status">Preparing {melody.title}…</p>;
  return <ToneControls melody={melody} tone={tone} />;
}

function ToneControls({ melody, tone }: Readonly<{ melody: Melody; tone: Tone }>) {
  const context = useRef<AudioContext | null>(null);
  const playing = useRef<OscillatorNode | null>(null);
  const [state, setState] = useState<'idle' | 'playing' | 'rendering'>('idle');

  // Silence the sound when the player goes away.
  useEffect(
    () => () => {
      playing.current?.stop();
      void context.current?.close();
    },
    [],
  );

  const stop = () => {
    playing.current?.stop();
    playing.current = null;
    setState('idle');
  };

  const play = async () => {
    // Created on the first press, as browsers only allow sound after a user gesture.
    const audio = context.current ?? new AudioContext();
    context.current = audio;
    await audio.resume();
    const oscillator = scheduleTone(audio, tone);
    oscillator.onended = () => {
      if (playing.current === oscillator) stop();
    };
    playing.current = oscillator;
    setState('playing');
  };

  const download = () => {
    setState('rendering');
    void downloadWav(tone, `${melody.id}-pitch-reference.wav`).finally(() => {
      setState('idle');
    });
  };

  const busy = state === 'rendering';
  return (
    <div>
      {state === 'playing' ? (
        <button type="button" onClick={stop}>
          Stop
        </button>
      ) : (
        <button type="button" onClick={() => void play()} disabled={busy}>
          Play
        </button>
      )}
      <button type="button" onClick={download} disabled={busy}>
        Download
      </button>
      <p role="status">
        {state === 'playing' && `Playing ${melody.title}`}
        {busy && 'Preparing download…'}
      </p>
    </div>
  );
}
