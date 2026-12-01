'use client';

import { VOICES, type VoiceId } from '@trombone-synth/contracts';
import { Music } from 'lucide-react';
import { useState } from 'react';

import { inMyVoice, SOURCES, type SourceId } from '../lib/sounds';
import { TransportContext } from '../lib/use-transport';
import { useAddress, useChoice, useInView, usePageTransport } from '../lib/use-studio';
import { DockedPlayer } from './docked-player';
import { Listen } from './listen';
import { MelodyList } from './melody-list';
import { Card } from './ui';
import { Upload } from './upload';

/** The source as the docked player names it, with the voice for my model or recording. */
function sourceLabel(source: SourceId, voice: VoiceId): string {
  if (!inMyVoice(source)) return SOURCES[source].label;
  return `${SOURCES[source].label}, ${VOICES.find(({ id }) => id === voice)?.name ?? voice}`;
}

function NothingChosen() {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"
      >
        <Music className="size-6" />
      </span>
      <h2 id="listen-heading" className="text-lg font-semibold">
        Listen
      </h2>
      <p className="max-w-sm text-ink-muted">Choose a melody to hear it.</p>
    </Card>
  );
}

/** Pick a melody on one side; hear and compare it on the other. */
export function Studio() {
  const [address, setAddress] = useAddress();
  const { choice, library, upload, chooseLibrary, chooseUpload } = useChoice(address, setAddress);
  const transport = usePageTransport();
  // The docked player shows only while the main controls are out of view.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const barInView = useInView(bar);
  // Only a test tune has a real recording, in the voices it was recorded in.
  const recorded = library?.recordings ?? [];
  const source =
    address.source === 'recording' && recorded.length === 0 ? 'pitch-reference' : address.source;
  const voice =
    source === 'recording' && !recorded.includes(address.voice)
      ? (recorded[0] ?? address.voice)
      : address.voice;

  return (
    <TransportContext value={transport}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
        <section aria-labelledby="melody-heading" className="grid gap-5">
          <h2 id="melody-heading" className="text-lg font-semibold tracking-tight">
            Choose a melody
          </h2>
          <MelodyList selected={library?.id} onSelect={chooseLibrary} />
          <Upload chosen={upload} onSelect={chooseUpload} />
        </section>
        <section aria-labelledby="listen-heading" className="lg:sticky lg:top-6">
          {choice ? (
            <Listen
              key={choice.key}
              choice={choice}
              about={library}
              source={source}
              voice={voice}
              recorded={recorded}
              onSource={(source) => {
                setAddress({ source });
              }}
              onVoice={(voice) => {
                setAddress({ voice });
              }}
              transportRef={setBar}
            />
          ) : (
            <NothingChosen />
          )}
        </section>
      </div>
      {choice && (
        <DockedPlayer title={choice.title} source={sourceLabel(source, voice)} hidden={barInView} />
      )}
    </TransportContext>
  );
}
