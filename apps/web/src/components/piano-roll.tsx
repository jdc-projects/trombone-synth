'use client';

import type { Melody } from '@trombone-synth/performance';
import { useId, useRef, type PointerEvent } from 'react';

import { layOut, noteName, octaveCs, type RollPoint } from '../lib/roll';

const WIDTH = 1000;
const HEIGHT = 100;

/** The melody laid out in the drawing's coordinates: one path per note, and where pitches sit. */
function draw(melody: Melody) {
  const roll = layOut(melody);
  const span = roll.duration || 1;
  const x = (time: number) => (time / span) * WIDTH;
  const y = (pitch: number) => HEIGHT - ((pitch - roll.low) / (roll.high - roll.low)) * HEIGHT;
  const path = (points: RollPoint[]) =>
    points.map(({ time, pitch }, index) => `${index ? 'L' : 'M'}${x(time)} ${y(pitch)}`).join(' ');
  return { roll, span, x, y, paths: roll.lines.map(path) };
}

type Drawing = ReturnType<typeof draw>;

function Notes({
  paths,
  stroke,
  className,
  clipPath,
}: Readonly<{ paths: string[]; stroke: number; className: string; clipPath?: string }>) {
  return (
    <g
      className={className}
      strokeWidth={stroke}
      strokeLinecap="round"
      fill="none"
      clipPath={clipPath}
    >
      {paths.map((line, index) => (
        <path key={index} d={line} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  );
}

function OctaveLines({ drawing }: Readonly<{ drawing: Drawing }>) {
  return octaveCs(drawing.roll.low, drawing.roll.high).map((c) => (
    <line
      key={c}
      x1={0}
      x2={WIDTH}
      y1={drawing.y(c)}
      y2={drawing.y(c)}
      className="stroke-line"
      strokeDasharray="4 4"
      vectorEffect="non-scaling-stroke"
    />
  ));
}

/** Labels drawn in HTML, as text in the stretched drawing would be distorted. */
function OctaveLabels({ drawing }: Readonly<{ drawing: Drawing }>) {
  const { low, high } = drawing.roll;
  return octaveCs(low, high).map((c) => (
    <span
      key={c}
      aria-hidden="true"
      className="pointer-events-none absolute left-1 -translate-y-full text-[0.6875rem] leading-none text-ink-muted"
      style={{ top: `${String(((high - c) / (high - low)) * 100)}%` }}
    >
      {noteName(c)}
    </span>
  ));
}

/** The notes played so far, lit, and the playhead. */
function Played({ drawing, position }: Readonly<{ drawing: Drawing; position: number }>) {
  const clip = useId();
  const playhead = Math.min(drawing.x(position), WIDTH);
  return (
    <>
      <clipPath id={clip}>
        {/* From left of the start, so the first note's rounded end is lit too. */}
        <rect x={-20} y={-10} width={playhead + 20} height={HEIGHT + 20} />
      </clipPath>
      <Notes
        paths={drawing.paths}
        stroke={7}
        className="stroke-accent"
        clipPath={`url(#${clip})`}
      />
      <line
        x1={playhead}
        x2={playhead}
        y1={-6}
        y2={HEIGHT + 6}
        className="stroke-ink"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </>
  );
}

/** Clicking or dragging across the roll seeks to that moment. */
function useSeek(span: number, onSeek: ((seconds: number) => void) | undefined) {
  const frame = useRef<HTMLDivElement>(null);
  const seekTo = (event: PointerEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!onSeek || !box?.width) return;
    onSeek(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * span);
  };
  return {
    ref: frame,
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      seekTo(event);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) seekTo(event);
    },
  };
}

const SVG = {
  viewBox: `0 0 ${String(WIDTH)} ${String(HEIGHT)}`,
  preserveAspectRatio: 'none',
  className: 'absolute inset-0 size-full overflow-visible',
  'aria-hidden': true,
} as const;

/**
 * Every note as a line in time and pitch, following its slides, with octave marks, the played
 * part lit up to the playhead, and seeking by click or drag when `onSeek` is given.
 */
export function PianoRoll({
  melody,
  position,
  onSeek,
  className = '',
}: Readonly<{
  melody: Melody;
  position: number;
  onSeek?: (seconds: number) => void;
  className?: string;
}>) {
  const drawing = draw(melody);
  const seek = useSeek(drawing.span, onSeek);
  return (
    <div
      {...(onSeek ? seek : { ref: seek.ref })}
      className={`relative ${onSeek ? 'cursor-pointer touch-none' : ''} ${className}`}
    >
      <svg {...SVG}>
        <OctaveLines drawing={drawing} />
        <Notes paths={drawing.paths} stroke={7} className="stroke-roll" />
        <Played drawing={drawing} position={position} />
      </svg>
      <OctaveLabels drawing={drawing} />
    </div>
  );
}

/** A small picture of the melody's notes, as on its card. */
export function MiniRoll({
  melody,
  className = '',
}: Readonly<{ melody: Melody; className?: string }>) {
  return (
    <span className={`relative block ${className}`}>
      <svg {...SVG}>
        <Notes paths={draw(melody).paths} stroke={3} className="stroke-roll" />
      </svg>
    </span>
  );
}
