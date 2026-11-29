'use client';

import type { Melody } from '@trombone-synth/contracts';
import { useState } from 'react';

import { MelodyPicker } from './melody-picker';
import { ReferencePlayer } from './reference-player';

export function Studio() {
  const [melody, setMelody] = useState<Melody>();

  return (
    <>
      <section aria-labelledby="melody-heading">
        <h2 id="melody-heading">1. Choose a melody</h2>
        <MelodyPicker selected={melody} onSelect={setMelody} />
      </section>
      <section aria-labelledby="source-heading">
        <h2 id="source-heading">2. Sound</h2>
        <p>Pitch reference: a plain sine wave at each note&apos;s pitch, following every slide.</p>
      </section>
      <section aria-labelledby="result-heading">
        <h2 id="result-heading">3. Listen</h2>
        {melody ? (
          // A new player per melody, so playback of the last one stops.
          <ReferencePlayer key={melody.id} melody={melody} />
        ) : (
          <p>Choose a melody to hear it.</p>
        )}
      </section>
    </>
  );
}
