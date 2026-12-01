'use client';

import type { Render } from '@trombone-synth/contracts';
// The chart's only importer loads this module on demand (model-render.tsx), so Recharts does too.
// react-doctor-disable-next-line react-doctor/prefer-dynamic-import
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';

import { noteName } from '../lib/roll';

type Curves = Render['curves'];

/** Points drawn per second: enough to show every slide, few enough to draw quickly. */
const DRAWN_PER_SECOND = 50;
/** Rows per second in the table that stands in for the chart. */
const LISTED_PER_SECOND = 10;

interface Point {
  time: number;
  f0Hz: number;
  loudnessDb: number;
}

/** Every frame at a lower rate, as points in time. */
function points({ frameRate, f0Hz, loudnessDb }: Curves, perSecond: number): Point[] {
  const step = frameRate / perSecond;
  return f0Hz.flatMap((pitch, frame) =>
    frame % step === 0
      ? [{ time: frame / frameRate, f0Hz: pitch, loudnessDb: loudnessDb[frame] ?? 0 }]
      : [],
  );
}

const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
const seconds = (time: number) => `${time.toFixed(1)} s`;

function summary({ frameRate, f0Hz, loudnessDb }: Curves): string {
  const [lowHz, highHz] = range(f0Hz);
  const [quietDb, loudDb] = range(loudnessDb);
  return (
    `${seconds(f0Hz.length / frameRate)} at ${String(frameRate)} frames a second. ` +
    `Pitch from ${lowHz.toFixed(1)} to ${highHz.toFixed(1)} Hz; ` +
    `loudness from ${quietDb.toFixed(1)} to ${loudDb.toFixed(1)} dB.`
  );
}

const SEMITONE = 2 ** (1 / 12);
/** A semitone of space above and below the pitches, so none sits on an edge. */
const pitchDomain = ([low, high]: readonly [number, number]): [number, number] => [
  low / SEMITONE,
  high * SEMITONE,
];
/** Whole tens of decibels around the loudness. */
const loudnessDomain = ([low, high]: readonly [number, number]): [number, number] => [
  Math.floor(low / 10) * 10,
  Math.ceil(high / 10) * 10,
];

/** A tick every 20 dB, or every 10 dB over a narrow range. */
function loudnessTicks([low, high]: [number, number]): number[] {
  const step = high - low > 40 ? 20 : 10;
  return Array.from(
    { length: Math.floor((high - low) / step) + 1 },
    (_, index) => low + index * step,
  );
}

const noteOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const hzOf = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Ticks on whole notes, at most six of them, so the axis reads in note names. */
function pitchTicks([low, high]: [number, number]): number[] {
  const first = Math.ceil(noteOf(low));
  const last = Math.floor(noteOf(high));
  const step = [1, 2, 3, 4, 6, 12].find((each) => (last - first) / each < 6) ?? 12;
  const notes = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  return notes.filter((note) => note % step === 0).map(hzOf);
}

const TOOLTIP = {
  labelFormatter: (label: unknown) => seconds(Number(label)),
  contentStyle: {
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    borderRadius: '0.5rem',
    color: 'var(--ink)',
  },
  // Items otherwise take Recharts' default series blue, which is too faint on the surface: the
  // curves are coloured by class, which the tooltip never sees.
  itemStyle: { color: 'var(--ink)' },
} as const;

const CHART = { responsive: true, style: { width: '100%', height: 160 } } as const;
const LINE = { type: 'linear', dot: false, isAnimationActive: false, strokeWidth: 2 } as const;

/** The pitch and loudness curves a model receives, with a table as a text alternative. */
export function CurvesChart({ curves }: Readonly<{ curves: Curves }>) {
  const drawn = points(curves, DRAWN_PER_SECOND);
  const time = (
    <XAxis
      dataKey="time"
      type="number"
      domain={[0, 'dataMax']}
      tickFormatter={seconds}
      tickMargin={6}
    />
  );
  const loudness = loudnessDomain(range(curves.loudnessDb));
  return (
    <figure aria-labelledby="curves-caption" className="grid gap-2">
      <figcaption id="curves-caption" className="text-sm text-ink-muted">
        <strong className="font-medium text-ink">Curves sent to the model.</strong>{' '}
        {summary(curves)}
      </figcaption>
      <p aria-hidden="true" className="text-xs font-medium text-ink-muted">
        Pitch
      </p>
      <LineChart {...CHART} data={drawn} syncId="curves" title="Pitch (Hz) over time">
        <CartesianGrid strokeDasharray="3 3" />
        {time}
        <YAxis
          scale="log"
          domain={pitchDomain(range(curves.f0Hz))}
          ticks={pitchTicks(pitchDomain(range(curves.f0Hz)))}
          tickFormatter={(hz: number) => noteName(noteOf(hz))}
          width={56}
          tickMargin={4}
        />
        <Tooltip {...TOOLTIP} />
        <Line {...LINE} dataKey="f0Hz" name="Pitch" unit=" Hz" className="pitch-curve" />
      </LineChart>
      <p aria-hidden="true" className="text-xs font-medium text-ink-muted">
        Loudness
      </p>
      <LineChart {...CHART} data={drawn} syncId="curves" title="Loudness (dB) over time">
        <CartesianGrid strokeDasharray="3 3" />
        {time}
        <YAxis
          domain={loudness}
          ticks={loudnessTicks(loudness)}
          unit=" dB"
          width={56}
          tickMargin={4}
        />
        <Tooltip {...TOOLTIP} />
        <Line
          {...LINE}
          dataKey="loudnessDb"
          name="Loudness"
          unit=" dB"
          className="loudness-curve"
        />
      </LineChart>
      <details className="text-sm">
        <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-accent">
          The curves as a table, every 0.1 s
        </summary>
        <table className="mt-2 w-full text-left tabular-nums [&_td]:py-0.5 [&_th]:py-0.5">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Pitch (Hz)</th>
              <th scope="col">Loudness (dB)</th>
            </tr>
          </thead>
          <tbody>
            {points(curves, LISTED_PER_SECOND).map((point) => (
              <tr key={point.time}>
                <th scope="row">{seconds(point.time)}</th>
                <td>{point.f0Hz.toFixed(2)}</td>
                <td>{point.loudnessDb.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
