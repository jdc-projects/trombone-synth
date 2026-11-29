'use client';

import type { Render } from '@trombone-synth/contracts';
// The chart's only importer loads this module on demand (model-render.tsx), so Recharts does too.
// react-doctor-disable-next-line react-doctor/prefer-dynamic-import
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';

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

const CHART = { responsive: true, style: { width: '100%', height: 200 } } as const;
const LINE = { type: 'linear', dot: false, isAnimationActive: false, strokeWidth: 2 } as const;

/** The pitch and loudness curves a model receives, with a table as a text alternative. */
export function CurvesChart({ curves }: Readonly<{ curves: Curves }>) {
  const drawn = points(curves, DRAWN_PER_SECOND);
  const time = (
    <XAxis dataKey="time" type="number" domain={[0, 'dataMax']} tickFormatter={seconds} />
  );
  return (
    <figure aria-labelledby="curves-caption">
      <figcaption id="curves-caption">
        <strong>Curves sent to the model.</strong> {summary(curves)}
      </figcaption>
      <LineChart {...CHART} data={drawn} syncId="curves" title="Pitch (Hz) over time">
        <CartesianGrid strokeDasharray="3 3" />
        {time}
        <YAxis scale="log" domain={pitchDomain} unit=" Hz" width={80} />
        <Tooltip labelFormatter={(label) => seconds(Number(label))} />
        <Line {...LINE} dataKey="f0Hz" name="Pitch" unit=" Hz" className="pitch-curve" />
      </LineChart>
      <LineChart {...CHART} data={drawn} syncId="curves" title="Loudness (dB) over time">
        <CartesianGrid strokeDasharray="3 3" />
        {time}
        <YAxis domain={loudnessDomain} unit=" dB" width={80} />
        <Tooltip labelFormatter={(label) => seconds(Number(label))} />
        <Line
          {...LINE}
          dataKey="loudnessDb"
          name="Loudness"
          unit=" dB"
          className="loudness-curve"
        />
      </LineChart>
      <details>
        <summary>The curves as a table, every 0.1 s</summary>
        <table>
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
