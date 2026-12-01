'use client';

import { VOICES, type VoiceId } from '@trombone-synth/contracts';
import { Check, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Label, Radio, RadioGroup } from 'react-aria-components';

import { SOURCES, type SourceId } from '../lib/sounds';
import { Spinner } from './ui';

/** How far a source has got with the chosen melody, as its tab shows it. */
export type Readiness =
  'ready' | 'working' | 'rendering' | 'failed' | 'idle' | 'untrained' | 'recorded';

const READINESS: Record<Readiness, { text: string; icon?: ReactNode }> = {
  ready: { text: 'Ready', icon: <Check aria-hidden="true" className="size-3.5" /> },
  working: { text: 'Preparing', icon: <Spinner className="size-3" /> },
  rendering: { text: 'Rendering', icon: <Spinner className="size-3" /> },
  failed: { text: 'Failed', icon: <CircleAlert aria-hidden="true" className="size-3.5" /> },
  idle: { text: 'Not rendered yet' },
  untrained: { text: 'Not trained yet' },
  recorded: { text: 'Loads when chosen' },
};

const SEGMENT =
  'flex cursor-pointer flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left transition-colors outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-accent data-[hovered]:bg-surface data-[selected]:bg-surface data-[selected]:shadow-sm data-[selected]:ring-1 data-[selected]:ring-line';

/** Switch the sound between the sources; the playhead stays where it is. */
export function SourcePicker({
  source,
  sources,
  readiness,
  onChange,
}: Readonly<{
  source: SourceId;
  /** The sources this melody has: the real recording only for a test tune. */
  sources: readonly SourceId[];
  readiness: Record<SourceId, Readiness>;
  onChange: (source: SourceId) => void;
}>) {
  return (
    <RadioGroup
      value={source}
      onChange={(value) => {
        onChange(value as SourceId);
      }}
      orientation="horizontal"
    >
      <Label className="sr-only">Sound</Label>
      <div
        className={`grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1 ${sources.length > 4 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}
      >
        {sources.map((id) => {
          const { text, icon } = READINESS[readiness[id]];
          return (
            <Radio key={id} value={id} aria-describedby={`source-${id}-state`} className={SEGMENT}>
              <span className="text-sm font-semibold">{SOURCES[id].label}</span>
              <span
                id={`source-${id}-state`}
                className="flex items-center gap-1 text-xs text-ink-muted"
              >
                {icon}
                {text}
              </span>
            </Radio>
          );
        })}
      </div>
    </RadioGroup>
  );
}

const MY_VOICES = VOICES.filter(({ model }) => model === 'mine');

/** The voice my model plays in, or my recording was made in. */
export function VoicePicker({
  shown,
  voice,
  offered = MY_VOICES.map(({ id }) => id),
  onChange,
}: Readonly<{
  shown: boolean;
  voice: VoiceId;
  /** The voices to choose between, of my own. */
  offered?: readonly VoiceId[];
  onChange: (voice: VoiceId) => void;
}>) {
  if (!shown) return null;
  return (
    <RadioGroup
      value={voice}
      onChange={(value) => {
        onChange(value as VoiceId);
      }}
      orientation="horizontal"
      className="flex flex-wrap items-center gap-2"
    >
      <Label className="text-sm font-medium text-ink-muted">Voice</Label>
      {MY_VOICES.filter(({ id }) => offered.includes(id)).map(({ id, name }) => (
        <Radio
          key={id}
          value={id}
          className="cursor-pointer rounded-full border border-line px-3 py-1 text-sm transition-colors outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-accent data-[hovered]:bg-surface-muted data-[selected]:border-accent data-[selected]:bg-accent data-[selected]:text-accent-ink"
        >
          {name}
        </Radio>
      ))}
    </RadioGroup>
  );
}
