'use client';

import { VOICES, type Melody, type VoiceId } from '@trombone-synth/contracts';
import { useState } from 'react';

import type { Choice } from '../lib/choice';
import { SOURCES, type SourceId } from '../lib/sounds';
import { MelodyPicker } from './melody-picker';
import { ModelRender } from './model-render';
import { Player } from './player';
import { Upload } from './upload';

type Model = 'professional' | 'mine';
type Source = SourceId | Model;

const MODELS: Record<Model, { label: string; description: string }> = {
  professional: {
    label: 'Professional model',
    description: 'Model B, trained on free professional trombone samples.',
  },
  mine: {
    label: 'My model',
    description: 'Model A, trained on my own playing, open or muted.',
  },
};

const MY_VOICES = VOICES.filter(({ model }) => model === 'mine');

const libraryChoice = (melody: Melody): Choice => ({
  key: `library:${melody.id}`,
  name: melody.id,
  title: melody.title,
  melody: melody.id,
});

function SourceOption({
  id,
  label,
  description,
  source,
  onChange,
}: Readonly<{
  id: Source;
  label: string;
  description: string;
  source: Source;
  onChange: (source: Source) => void;
}>) {
  return (
    <div>
      <label>
        <input
          type="radio"
          name="source"
          value={id}
          checked={source === id}
          aria-describedby={`source-${id}-description`}
          onChange={() => {
            onChange(id);
          }}
        />
        {label}
      </label>
      <small id={`source-${id}-description`}>{description}</small>
    </div>
  );
}

function Result({
  choice,
  source,
  voice,
}: Readonly<{ choice: Choice; source: Source; voice: VoiceId }>) {
  // A new player per melody and source, so playback of the last one stops.
  if (source === 'professional') {
    return <ModelRender key={`${choice.key}:professional`} choice={choice} voice="professional" />;
  }
  if (source === 'mine')
    return <ModelRender key={`${choice.key}:${voice}`} choice={choice} voice={voice} />;
  return <Player key={`${choice.key}:${source}`} choice={choice} source={source} />;
}

export function Studio() {
  const [choice, setChoice] = useState<Choice>();
  const [library, setLibrary] = useState<Melody>();
  const [source, setSource] = useState<Source>('pitch-reference');
  const [voice, setVoice] = useState<VoiceId>('open');

  const chooseLibrary = (melody: Melody) => {
    setLibrary(melody);
    setChoice(libraryChoice(melody));
  };
  const chooseUpload = (upload: Choice) => {
    setLibrary(undefined);
    setChoice(upload);
  };
  const options = [...Object.entries(SOURCES), ...Object.entries(MODELS)] as [
    Source,
    { label: string; description: string },
  ][];

  return (
    <>
      <section aria-labelledby="melody-heading">
        <h2 id="melody-heading">1. Choose a melody</h2>
        <MelodyPicker selected={library} onSelect={chooseLibrary} />
        <Upload onSelect={chooseUpload} />
      </section>
      <section aria-labelledby="source-heading">
        <h2 id="source-heading">2. Sound</h2>
        <fieldset>
          <legend>Source</legend>
          {options.map(([id, { label, description }]) => (
            <SourceOption
              key={id}
              id={id}
              label={label}
              description={description}
              source={source}
              onChange={setSource}
            />
          ))}
        </fieldset>
        {source === 'mine' && (
          <fieldset>
            <legend>Voice</legend>
            {MY_VOICES.map(({ id, name }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="voice"
                  value={id}
                  checked={voice === id}
                  onChange={() => {
                    setVoice(id);
                  }}
                />
                {name}
              </label>
            ))}
          </fieldset>
        )}
      </section>
      <section aria-labelledby="result-heading">
        <h2 id="result-heading">3. Listen</h2>
        {choice ? (
          <Result choice={choice} source={source} voice={voice} />
        ) : (
          <p>Choose a melody to hear it.</p>
        )}
      </section>
    </>
  );
}
