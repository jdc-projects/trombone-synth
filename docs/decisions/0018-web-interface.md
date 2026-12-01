# 0018: Tailwind CSS and React Aria Components for the web interface

**State:** decided

## Context

The first web app used browser-default controls with a few lines of CSS: usable, but unfinished to
look at, awkward on a phone, and unable to compare sources (#39). The redesign needs a visual
system that works in light and dark, and controls that go beyond native elements (radio cards, a
segmented source switch, a seek slider, a popover, a disclosure, a file drop zone) while keeping
WCAG 2.2 AA, including keyboard and screen reader use. Checked December 2026, against Next.js 16
and React 19.

## Decision

Tailwind CSS 4 for styling, with the app's colours as CSS variables in `globals.css` so each has a
light and a dark value; React Aria Components (Adobe) for every interactive control; Lucide for
icons. Components are written in the app rather than copied from a kit, as there are few of them.

## Options

| Option                              | Pros                                                                                                       | Cons                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Tailwind + React Aria Components    | Strictest keyboard, focus and screen reader behaviour of the headless libraries; styled by data attributes | Hidden native inputs need tests to click the visible card; more markup than a kit  |
| Tailwind + Radix (or shadcn/ui)     | Widely used; shadcn/ui gives ready-styled components                                                       | shadcn/ui code is copied in and then owned; Radix has no drop zone or file trigger |
| A styled kit (MUI, Chakra, Mantine) | Complete out of the box                                                                                    | Its own look to override; runtime styling cost; larger bundle                      |
| Hand-written CSS on native controls | No dependencies                                                                                            | Segmented controls, popovers and sliders built and made accessible by hand         |
