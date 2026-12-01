'use client';

import { VOICES, type Render, type VoiceId } from '@trombone-synth/contracts';
import { ChevronDown, Info, Music } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, type Ref } from 'react';
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Disclosure,
  DisclosurePanel,
  Heading,
  Popover,
} from 'react-aria-components';

import type { Choice } from '../lib/choice';
import { useNotes } from '../lib/melodies';
import { describeRoll } from '../lib/roll';
import { inMyVoice, SOURCE_IDS, SOURCES, type SourceId } from '../lib/sounds';
import { focusRing } from '../lib/styles';
import { useSources } from '../lib/use-sources';
import { usePosition, useTransport, useTransportState } from '../lib/use-transport';
import { ModelStage } from './model-stage';
import { PianoRoll } from './piano-roll';
import { SourcePicker, VoicePicker } from './source-picker';
import { TransportBar } from './transport-bar';
import { Card } from './ui';

// The chart library is large, and only needed once a model has been asked for.
const CurvesChart = dynamic(() => import('./curves-chart').then(({ CurvesChart }) => CurvesChart), {
  ssr: false,
  loading: () => <p className="text-sm text-ink-muted">Drawing the curves…</p>,
});

/** A library melody's provenance. */
interface About {
  source: string;
  licence: string;
}

/** How the panel names the chosen model, for its offer and progress. */
function modelName(source: SourceId, voice: VoiceId): string {
  if (source !== 'mine') return 'professional model';
  const name = VOICES.find(({ id }) => id === voice)?.name ?? voice;
  return `model of my playing (${name.toLowerCase()})`;
}

function AboutMelody({ about }: Readonly<{ about: About }>) {
  return (
    <DialogTrigger>
      <AriaButton
        aria-label="About this melody"
        className={`rounded-full p-1 text-ink-muted data-[hovered]:text-ink ${focusRing}`}
      >
        <Info aria-hidden="true" className="size-4" />
      </AriaButton>
      <Popover
        placement="bottom start"
        className="max-w-xs rounded-xl border border-line bg-surface p-4 text-sm shadow-lg"
      >
        <Dialog className="outline-none">
          <Heading slot="title" className="font-semibold">
            About this melody
          </Heading>
          <p className="mt-1 text-ink-muted">{about.source}.</p>
          <p className="mt-2 text-ink-muted">Licence: {about.licence}.</p>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

function Header({ title, about }: Readonly<{ title: string; about: About | undefined }>) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"
      >
        <Music className="size-5" />
      </span>
      <div className="min-w-0">
        <h2
          id="listen-heading"
          className="flex items-center gap-1 text-lg font-semibold tracking-tight"
        >
          <span className="truncate">{title}</span>
          {about && <AboutMelody about={about} />}
        </h2>
        <p className="text-sm text-ink-muted">
          {about?.source ?? 'Your MIDI file, played in your browser.'}
        </p>
      </div>
    </div>
  );
}

/** The melody's notes with the playhead, which can be clicked or dragged to seek. */
function Roll({ choice }: Readonly<{ choice: Choice }>) {
  const { data: melody, isError } = useNotes(choice);
  const transport = useTransport();
  const position = usePosition();
  const { loaded } = useTransportState();
  if (isError) return null;
  if (!melody) {
    return (
      <div className="h-full animate-pulse rounded-lg bg-surface-muted motion-reduce:animate-none" />
    );
  }
  const seek = (seconds: number) => {
    transport.seek(seconds);
  };
  return (
    <figure className="h-full" aria-label={`The notes of ${choice.title}`}>
      <PianoRoll
        melody={melody}
        position={position}
        onSeek={loaded ? seek : undefined}
        className="h-full"
      />
      <figcaption className="sr-only">{describeRoll(melody)}</figcaption>
    </figure>
  );
}

/** The curves the chosen model was given, folded away until asked for. */
function WhatTheModelHears({ render, open }: Readonly<{ render: Render; open: boolean }>) {
  return (
    <Disclosure defaultExpanded={open} className="border-t border-line">
      <Heading className="m-0">
        <AriaButton
          slot="trigger"
          className={`group flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium sm:px-5 data-[hovered]:bg-surface-muted ${focusRing}`}
        >
          What the model hears
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
          />
        </AriaButton>
      </Heading>
      <DisclosurePanel className="px-4 pb-4 sm:px-5">
        <CurvesChart curves={render.curves} />
      </DisclosurePanel>
    </Disclosure>
  );
}

/** Hear the chosen melody through every source, switching between them as it plays. */
export function Listen({
  choice,
  about,
  source,
  voice,
  recorded,
  onSource,
  onVoice,
  transportRef,
}: Readonly<{
  choice: Choice;
  about: About | undefined;
  source: SourceId;
  voice: VoiceId;
  /** The voices the melody was really recorded in: none unless it is a test tune. */
  recorded: readonly VoiceId[];
  onSource: (source: SourceId) => void;
  onVoice: (voice: VoiceId) => void;
  transportRef?: Ref<HTMLDivElement>;
}>) {
  const transport = useTransport();
  const sources = useSources(choice, source, voice, recorded);
  const offered = SOURCE_IDS.filter((id) => id !== 'recording' || recorded.length > 0);
  const { model, render, problem, buffer } = sources;

  // The playhead carries on from where it was in whichever sound is chosen.
  useEffect(() => {
    transport.load(buffer ?? null);
  }, [transport, buffer]);
  // A new melody starts from the beginning.
  useEffect(
    () => () => {
      transport.reset();
    },
    [transport],
  );

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <Header title={choice.title} about={about} />
        <SourcePicker
          source={source}
          sources={offered}
          readiness={sources.readiness}
          onChange={onSource}
        />
        <VoicePicker
          shown={inMyVoice(source)}
          voice={voice}
          {...(source === 'recording' && { offered: recorded })}
          onChange={onVoice}
        />
        <p className="text-sm text-ink-muted">{SOURCES[source].description}</p>

        {/* The model's offer or progress covers the roll, growing the box if it needs more room. */}
        <div className="relative grid min-h-40 rounded-xl border border-line bg-canvas sm:min-h-48">
          <div className="absolute inset-3">
            <Roll choice={choice} />
          </div>
          {model && (
            <ModelStage
              state={model.state}
              model={modelName(source, voice)}
              trained={sources.trained}
              onRender={sources.ask}
              onRetry={model.retry}
            />
          )}
        </div>

        <TransportBar save={sources.save} ref={transportRef} />
        <p role="status" className="min-h-5 text-sm text-ink-muted empty:hidden">
          {sources.status}
        </p>
        {problem && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {problem}
          </p>
        )}
      </div>
      {render && <WhatTheModelHears render={render} open={model?.state.stage === 'untrained'} />}
    </Card>
  );
}
