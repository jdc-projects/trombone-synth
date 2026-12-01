# API

NestJS on the Fastify adapter. URI-versioned under `/api`; validation with Standard Schema (Zod)
pipes; the OpenAPI document is generated from the same schemas.

## Endpoints

| Method and path                                | Purpose                                                    |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `GET /api/v1/health`                           | Liveness                                                   |
| `GET /api/v1/voices`                           | Voices, with each voice's playable range and model version |
| `GET /api/v1/melodies`                         | [Library](../data/melody-library.md) entries               |
| `GET /api/v1/melodies/{id}/midi`               | Library MIDI file                                          |
| `GET /api/v1/melodies/{id}/recordings/{voice}` | Real recording of a test tune (FLAC, as recorded)          |
| `POST /api/v1/renders`                         | Start a render from a library id or an uploaded MIDI file  |
| `GET /api/v1/renders/{id}`                     | Render status                                              |
| `GET /api/v1/renders/{id}/audio`               | Rendered audio (FLAC)                                      |
| `GET /metrics`                                 | Prometheus scrape; not routed by the edge                  |

Each melody lists the voices it has a real recording in: my three voices for a test tune, none
otherwise. The API image carries `recordings/test/` for them.

`POST /api/v1/renders` takes JSON: a `voice` and either a library `melody` id or an uploaded file
as `midiBase64` ([why](../../decisions/0016-midi-upload.md)). It answers `202` with the job, the
[curves](performance-conversion.md) sent to the model and the numbers of notes moved and
clamped; for a voice with no deployed model, `200` with the curves and no job. A malformed
request answers `400`, an unknown melody `404`, and a file that is not a readable melody or is
too long `422`, saying why; a limit answers `429` or `503`, also saying why. Status is one of
`queued`, `starting` (queued with no worker ready: a cold start), `running`, `completed`, `failed`.
A job still queued after 10 minutes is cancelled.

## Limits and protection

| Concern | Rule                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------- |
| Upload  | MIDI only, at most 256 KiB, melody at most 60 s                                                               |
| Rate    | 6 endpoint renders a minute per client (the address the edge appends to `X-Forwarded-For`)                    |
| Spend   | 100 endpoint renders a UTC day, which bounds serving spend; the API never reads the Runpod balance            |
| Repeats | Identical renders (curves, voice, model version) are shared while running and served from a 64 MB cache after |

The API is stateless apart from that cache and in-flight job metadata, so it runs as one replica.
Uploaded files are not persisted. The Runpod key never reaches the browser.
