'use client';

import type { Melody } from '@trombone-synth/contracts';
import { useState } from 'react';

import { SOURCES, type SourceId } from '../lib/sounds';
import { MelodyPicker } from './melody-picker';
import { Player } from './player';

export function Studio() {
  const [melody, setMelody] = useState<Melody>();
  const [source, setSource] = useState<SourceId>('pitch-reference');

  return (
    <>
      <section aria-labelledby="melody-heading">
        <h2 id="melody-heading">1. Choose a melody</h2>
        <MelodyPicker selected={melody} onSelect={setMelody} />
      </section>
      <section aria-labelledby="source-heading">
        <h2 id="source-heading">2. Sound</h2>
        <fieldset>
          <legend>Source</legend>
          {Object.entries(SOURCES).map(([id, { label, description }]) => (
            <div key={id}>
              <label>
                <input
                  type="radio"
                  name="source"
                  value={id}
                  checked={source === id}
                  aria-describedby={`source-${id}-description`}
                  onChange={() => {
                    setSource(id as SourceId);
                  }}
                />
                {label}
              </label>
              <small id={`source-${id}-description`}>{description}</small>
            </div>
          ))}
        </fieldset>
      </section>
      <section aria-labelledby="result-heading">
        <h2 id="result-heading">3. Listen</h2>
        {melody ? (
          // A new player per melody and source, so playback of the last one stops.
          <Player key={`${melody.id}:${source}`} melody={melody} source={source} />
        ) : (
          <p>Choose a melody to hear it.</p>
        )}
      </section>
    </>
  );
}
