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
| `GET /api/v1/melodies/{id}/recordings/{voice}` | Real recording of a test tune                              |
| `POST /api/v1/renders`                         | Start a render from a library id or an uploaded MIDI file  |
| `GET /api/v1/renders/{id}`                     | Render status                                              |
| `GET /api/v1/renders/{id}/audio`               | Rendered audio (FLAC)                                      |
| `GET /metrics`                                 | Prometheus scrape; not routed by the edge                  |

`POST /api/v1/renders` answers `202` with the job id, the [curves](performance-conversion.md) sent
to the model and the number of notes moved. Status is one of `queued`, `starting`, `running`,
`completed`, `failed`.

## Limits and protection

| Concern | Rule                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Upload  | MIDI only, at most 256 KiB, melody at most 60 s                                                                   |
| Rate    | Per-client limit on render creation                                                                               |
| Spend   | Daily render cap; renders refused when the Runpod balance is below the floor in [budget](../operations/budget.md) |
| Repeats | Identical renders (melody, voice, model version) are served from cache without calling the endpoint               |

The API is stateless apart from that cache and in-flight job metadata, so it runs as one replica.
Uploaded files are not persisted. The Runpod key never reaches the browser.
