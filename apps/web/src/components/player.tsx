'use client';

import { useQuery } from '@tanstack/react-query';
import type { Melody } from '@trombone-synth/contracts';
import { useEffect, useRef, useState } from 'react';

import {
  downloadWav,
  prepareSound,
  SoundBankError,
  type Sound,
  type SourceId,
} from '../lib/sounds';

/** Play or download a melody through one source. */
export function Player({ melody, source }: Readonly<{ melody: Melody; source: SourceId }>) {
  const { data: sound, error } = useQuery({
    queryKey: ['sound', source, melody.id],
    queryFn: ({ signal }) => prepareSound(melody.id, source, signal),
    retry: 1,
    staleTime: Infinity,
  });

  if (error instanceof SoundBankError) {
    return <p role="alert">Could not load the sampled trombone.</p>;
  }
  if (error) return <p role="alert">Could not read this melody.</p>;
  if (!sound) return <p role="status">Preparing {melody.title}…</p>;
  return <Controls melody={melody} source={source} sound={sound} />;
}

function Controls({
  melody,
  source,
  sound,
}: Readonly<{ melody: Melody; source: SourceId; sound: Sound }>) {
  const context = useRef<AudioContext | null>(null);
  const playing = useRef<AudioScheduledSourceNode | null>(null);
  // Each press of Play or Stop supersedes any start still waiting for the audio device.
  const press = useRef(0);
  const [isPlaying, setPlaying] = useState(false);
  const [isRendering, setRendering] = useState(false);
  const [failed, setFailed] = useState(false);

  // Silence the sound when the player goes away.
  useEffect(
    () => () => {
      playing.current?.stop();
      void context.current?.close();
    },
    [],
  );

  const stop = () => {
    press.current += 1;
    const node = playing.current;
    playing.current = null;
    node?.stop();
    setPlaying(false);
  };

  const play = async () => {
    // Created on the first press, as browsers only allow sound after a user gesture.
    const audio = context.current ?? new AudioContext();
    context.current = audio;
    stop();
    const thisPress = press.current;
    setPlaying(true);
    await audio.resume();
    if (press.current !== thisPress) return;
    const node = sound.start(audio);
    node.onended = () => {
      if (playing.current === node) stop();
    };
    playing.current = node;
  };

  const download = () => {
    if (isRendering) return;
    setRendering(true);
    setFailed(false);
    sound
      .render()
      .then((samples) => {
        downloadWav(samples, `${melody.id}-${source}.wav`);
      })
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setRendering(false);
      });
  };

  // Buttons stay focusable while busy, so keyboard users keep their place.
  return (
    <div>
      {isPlaying ? (
        <button type="button" onClick={stop}>
          Stop
        </button>
      ) : (
        <button type="button" onClick={() => void play()}>
          Play
        </button>
      )}
      <button type="button" onClick={download} aria-disabled={isRendering}>
        Download
      </button>
      <p role="status">
        {isPlaying && `Playing ${melody.title}`}
        {isPlaying && isRendering && ' · '}
        {isRendering && 'Preparing download…'}
      </p>
      {failed && <p role="alert">The download could not be prepared. Try again.</p>}
    </div>
  );
}
