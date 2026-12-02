'use client';

import { VOICES, type VariantId, type VoiceId } from '@trombone-synth/contracts';
import { Check, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Label, Radio, RadioGroup } from 'react-aria-components';

import { SOURCES, type SourceId } from '../lib/sounds';
import { sizeOf, trainingOf, variantOf, type Size, type Training } from '../lib/variants';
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

const PILL =
  'cursor-pointer rounded-full border border-line px-3 py-1 text-sm transition-colors outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-accent data-[hovered]:not-data-[selected]:bg-surface-muted data-[selected]:border-accent data-[selected]:bg-accent data-[selected]:text-accent-ink';

/** One row of pills: a label, then its choices. */
function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: Readonly<{
  label: string;
  value: T;
  options: readonly { id: T; name: string }[];
  onChange: (value: T) => void;
}>) {
  return (
    <RadioGroup
      value={value}
      onChange={(chosen) => {
        onChange(chosen as T);
      }}
      orientation="horizontal"
      className="flex flex-wrap items-center gap-2"
    >
      <Label className="text-sm font-medium text-ink-muted">{label}</Label>
      {options.map(({ id, name }) => (
        <Radio key={id} value={id} className={PILL}>
          {name}
        </Radio>
      ))}
    </RadioGroup>
  );
}

const SIZES: readonly { id: Size; name: string }[] = [
  { id: 'default', name: 'Default' },
  { id: 'larger', name: 'Larger' },
];
const TRAINING: readonly { id: Training; name: string }[] = [
  { id: 'default', name: '30k steps' },
  { id: 'longer', name: '90k steps' },
];

/** The model's size and how long it trained, which together make its variant. */
export function VariantPicker({
  shown,
  variant,
  onChange,
}: Readonly<{ shown: boolean; variant: VariantId; onChange: (variant: VariantId) => void }>) {
  if (!shown) return null;
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <Pills
        label="Size"
        value={sizeOf(variant)}
        options={SIZES}
        onChange={(size) => {
          onChange(variantOf(size, trainingOf(variant)));
        }}
      />
      <Pills
        label="Training"
        value={trainingOf(variant)}
        options={TRAINING}
        onChange={(training) => {
          onChange(variantOf(sizeOf(variant), training));
        }}
      />
    </div>
  );
}

const VOICE_NAMES = new Map(VOICES.map(({ id, name }) => [id, name]));

/** The voice my model plays in, or my recording was made in. */
export function VoicePicker({
  shown,
  voice,
  offered,
  onChange,
}: Readonly<{
  shown: boolean;
  voice: VoiceId;
  /** The voices to choose between, of my own. */
  offered: readonly VoiceId[];
  onChange: (voice: VoiceId) => void;
}>) {
  if (!shown) return null;
  return (
    <Pills
      label="Voice"
      value={voice}
      options={offered.map((id) => ({ id, name: VOICE_NAMES.get(id) ?? id }))}
      onChange={onChange}
    />
  );
}
