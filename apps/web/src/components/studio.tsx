'use client';

import { DEFAULT_VARIANT, type VariantId, type VoiceId } from '@trombone-synth/contracts';
import { Music } from 'lucide-react';
import { useState } from 'react';

import { modelName, sourceLabel } from '../lib/naming';
import { isModel, playable, recordedVoices, voiceOf, type SourceId } from '../lib/sounds';
import { TransportContext } from '../lib/use-transport';
import { useAddress, useChoice, useInView, usePageTransport } from '../lib/use-studio';
import { DockedPlayer } from './docked-player';
import { Listen } from './listen';
import { MelodyList, type MarkedModel } from './melody-list';
import { Card } from './ui';
import { Upload } from './upload';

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

/**
 * The model whose renders the melody list marks: the chosen one, or my open voice's default
 * variant while another source is chosen.
 */
function markedModel(source: SourceId, voice: VoiceId, variant: VariantId): MarkedModel {
  if (!isModel(source)) {
    return {
      voice: 'open',
      variant: DEFAULT_VARIANT,
      name: modelName('mine', 'open', DEFAULT_VARIANT),
    };
  }
  return { voice: voiceOf(source, voice), variant, name: modelName(source, voice, variant) };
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
  const recorded = recordedVoices(library);
  const { source, voice } = playable(address, recorded);

  return (
    <TransportContext value={transport}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
        <section aria-labelledby="melody-heading" className="grid gap-5">
          <h2 id="melody-heading" className="text-lg font-semibold tracking-tight">
            Choose a melody
          </h2>
          <MelodyList
            selected={library?.id}
            onSelect={chooseLibrary}
            marked={markedModel(source, voice, address.variant)}
          />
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
              variant={address.variant}
              recorded={recorded}
              onSource={(source) => {
                setAddress({ source });
              }}
              onVoice={(voice) => {
                setAddress({ voice });
              }}
              onVariant={(variant) => {
                setAddress({ variant });
              }}
              transportRef={setBar}
            />
          ) : (
            <NothingChosen />
          )}
        </section>
      </div>
      {choice && (
        <DockedPlayer
          title={choice.title}
          source={sourceLabel(source, voice, address.variant)}
          hidden={barInView}
        />
      )}
    </TransportContext>
  );
}
