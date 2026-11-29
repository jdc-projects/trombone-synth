# 0015: Curves chart

**State:** decided

## Context

The web app shows the pitch and loudness curves a model receives: up to 15,000 frames each. The
chart must be maintained, usable by keyboard and screen reader users (with a text alternative,
for WCAG 2.2 AA), work in light and dark themes and fit a React client component. Checked
November 2026.

## Decision

Recharts 3, drawing every fifth frame (50 points a second, enough to show each slide) as two
line charts that share a time axis, with a table of the values every 0.1 s as the text
alternative. Its `react-is` is pinned to React's major by an npm override, as Recharts asks.

## Options

| Option   | Pros                                                                                                       | Cons                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Recharts | React components; SVG text styled by CSS; keyboard and screen reader layer on by default; widely used, MIT | SVG slows with many points, so the curves are thinned for drawing |
| Chart.js | Fast canvas drawing                                                                                        | A canvas is opaque to assistive technology; imperative API        |
| ECharts  | Fast; generates descriptions                                                                               | Large bundle; imperative API behind a wrapper                     |
| visx     | Small, composable primitives                                                                               | Axes, tooltips and accessibility all built by hand                |
