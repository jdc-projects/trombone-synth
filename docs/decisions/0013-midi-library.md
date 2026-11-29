# 0013: MIDI library

**State:** decided

## Context

Parsing must expose raw controller events, so the bend range declared with RPN 0 can be read, and
the generated library needs a writer. It runs in the browser and in Node. Checked November 2026.

## Decision

`midi-file`: one small dependency for reading and writing, with every event kept as it is in the
file. Notes, tempo and bend range are interpreted in `packages/performance`.

## Options

| Option             | Pros                                                                  | Cons                                                                                  |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `midi-file`        | Most used (about 270k weekly downloads); reads and writes; raw events | No release since 2023, though the repository is active; JavaScript with bundled types |
| `@tonejs/midi`     | Notes, tempo and controllers already interpreted                      | No release since 2022; built on `midi-file`; its pitch bends assume a fixed range     |
| `midifile-ts`      | TypeScript; reads and writes                                          | Far less used (about 13k weekly downloads)                                            |
| `midi-json-parser` | Actively released                                                     | Read only; parses in a web worker, which complicates use in Node and tests            |
