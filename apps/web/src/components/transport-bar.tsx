'use client';

import { Download, Pause, Play } from 'lucide-react';
import { useState, type Ref } from 'react';
import { Slider, SliderThumb, SliderTrack } from 'react-aria-components';

import type { Save } from '../lib/listening';
import { formatTime, usePosition, useTransport, useTransportState } from '../lib/use-transport';
import { buttonClass, focusRing } from '../lib/styles';
import { Button } from './ui';

/** Play or pause from the button. Also used, smaller, by the docked player. */
const PLAY_SIZES = { large: 'size-12', small: 'size-10' } as const;

export function PlayButton({ size = 'large' }: Readonly<{ size?: keyof typeof PLAY_SIZES }>) {
  const transport = useTransport();
  const { playing, loaded } = useTransportState();
  const label = playing ? 'Pause' : 'Play';
  const Icon = { Pause, Play }[label];
  return (
    <Button
      variant="primary"
      aria-label={label}
      isDisabled={!(loaded || playing)}
      onPress={() => {
        transport.toggle();
      }}
      className={`shrink-0 rounded-full !p-0 ${PLAY_SIZES[size]}`}
    >
      <Icon aria-hidden="true" className="size-5 fill-current" />
    </Button>
  );
}

/** Where the sound has got to, and its length. */
export function Clock() {
  const position = usePosition();
  const { duration } = useTransportState();
  return (
    <span className="shrink-0 text-sm text-ink-muted tabular-nums">
      {formatTime(position)} / {formatTime(duration)}
    </span>
  );
}

function Seek() {
  const transport = useTransport();
  const position = usePosition();
  const { duration, loaded } = useTransportState();
  // While dragging, the thumb follows the pointer; the sound jumps when it is let go.
  const [dragging, setDragging] = useState<number>();
  return (
    <Slider
      aria-label="Position"
      minValue={0}
      maxValue={Math.max(duration, 0.1)}
      step={0.1}
      value={dragging ?? Math.min(position, duration)}
      isDisabled={!loaded}
      onChange={setDragging}
      onChangeEnd={(value) => {
        setDragging(undefined);
        transport.seek(value);
      }}
      formatOptions={{
        style: 'unit',
        unit: 'second',
        unitDisplay: 'long',
        maximumFractionDigits: 0,
      }}
      className="min-w-0 flex-1"
    >
      <SliderTrack className="group relative h-6 w-full data-[disabled]:opacity-50">
        {({ state }) => (
          <>
            <span className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-roll" />
            <span
              className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent"
              style={{ width: `${String(state.getThumbPercent(0) * 100)}%` }}
            />
            <SliderThumb
              className={`top-1/2 size-4 rounded-full border-2 border-accent bg-surface shadow ${focusRing}`}
            />
          </>
        )}
      </SliderTrack>
    </Slider>
  );
}

/** Play, pause, seek and save the sound of the chosen source. */
export function TransportBar({ save, ref }: Readonly<{ save: Save; ref?: Ref<HTMLDivElement> }>) {
  return (
    <div ref={ref} className="flex items-center gap-3">
      <PlayButton />
      <Seek />
      <Clock />
      {save && 'href' in save ? (
        <a href={save.href} download={save.fileName} className={buttonClass('quiet')}>
          <Download aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">Download</span>
        </a>
      ) : (
        <Button variant="quiet" isDisabled={!save} onPress={save?.onSave}>
          <Download aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">Download</span>
        </Button>
      )}
    </div>
  );
}
