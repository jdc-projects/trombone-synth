# 0016: MIDI upload format

**State:** decided

## Context

`POST /api/v1/renders` takes either a library melody or an uploaded MIDI file of at most 256 KiB,
with a voice. The request should be validated by the same Zod schemas as every other contract and
documented in the generated OpenAPI document.

## Decision

One JSON body: `voice` plus either `melody` (a library id) or `midiBase64`. The schema bounds the
decoded size, so an oversized file is refused before it is decoded.

## Options

| Option                | Pros                                                                                              | Cons                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| JSON with base64      | One content type and one schema for both cases; validated and documented like the rest of the API | A third larger on the wire, at most 342 KiB                                                               |
| `multipart/form-data` | The usual form upload; no encoding overhead                                                       | Another Fastify plugin; fields arrive outside the Zod pipe and the schema; two request shapes to document |
| Raw `audio/midi` body | Smallest request                                                                                  | The voice moves into the query string; two shapes for one endpoint                                        |
