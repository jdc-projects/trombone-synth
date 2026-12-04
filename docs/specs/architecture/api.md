# API

NestJS on the Fastify adapter. URI-versioned under `/api`; validation with Standard Schema (Zod)
pipes; the OpenAPI document is generated from the same schemas.

## Endpoints

| Method and path                                | Purpose                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `GET /api/v1/health`                           | Liveness and readiness; reports the [database](database.md)        |
| `GET /api/v1/voices`                           | Voices, each with its model's deployed variants and their releases |
| `GET /api/v1/melodies`                         | [Library](../data/melody-library.md) entries                       |
| `GET /api/v1/melodies/{id}/midi`               | Library MIDI file                                                  |
| `GET /api/v1/melodies/{id}/recordings/{voice}` | Real recording of a test tune (FLAC, as recorded)                  |
| `POST /api/v1/renders`                         | Start a render from a library id or an uploaded MIDI file          |
| `GET /api/v1/renders/{id}`                     | Render status                                                      |
| `GET /api/v1/renders/{id}/audio`               | Rendered audio (FLAC)                                              |
| `POST /api/v1/listening/pairs`                 | The next blind pair of the [listening test](listening-test.md)     |
| `POST /api/v1/listening/votes`                 | Vote for A or B; reveals what made each                            |
| `GET /api/v1/listening/results`                | Each source's standing, from every vote                            |
| `GET /api/v1/listening/clips/{id}`             | A clip of the test (FLAC)                                          |
| `GET /metrics`                                 | Prometheus scrape; not routed by the edge                          |

Each melody lists the voices it has a real recording in: my three voices for a test tune, none
otherwise. The API image carries `recordings/test/` for them.

`POST /api/v1/renders` takes JSON: a `voice`, optionally a model `variant`
([variants](model.md#variants); the default if left out), and either a library `melody` id or an
uploaded file as `midiBase64` ([why](../../decisions/0016-midi-upload.md)). It answers `202` with the job, the
[curves](performance-conversion.md) sent to the model and the numbers of notes moved and
clamped; for a voice whose variant has no deployed model, `200` with the curves and no job. A malformed
request answers `400`, an unknown melody `404`, and a file that is not a readable melody or is
too long `422`, saying why; the rate limit answers `429`, also saying why, and any render
request while Valkey is unreachable `503`. Status is one of
`queued`, `starting` (queued with no worker ready: a cold start), `running`, `completed`, `failed`.
A job still queued after 10 minutes is cancelled.

## Limits and protection

| Concern | Rule                                                                                                        |
| ------- | ----------------------------------------------------------------------------------------------------------- |
| Upload  | MIDI only, at most 256 KiB, melody at most 60 s                                                             |
| Rate    | 6 endpoint renders a minute per client (the address the edge appends to `X-Forwarded-For`)                  |
| Repeats | Identical renders (curves, voice, model version) are shared while running and kept in storage after (below) |
| Pairs   | 30 a minute per client                                                                                      |
| Votes   | 200 an hour per client; one per issued pair, no sooner than its clips can be heard                          |

## State

The API keeps no state of its own, so it runs as several replicas.

| What                                   | Where    | For how long                                         |
| -------------------------------------- | -------- | ---------------------------------------------------- |
| Finished renders                       | RustFS   | For good, until their model is no longer deployed    |
| Render jobs                            | Valkey   | 30 minutes; a job whose audio is in RustFS, 24 hours |
| Per-client rate limit                  | Valkey   | A minute                                             |
| A finished render while RustFS is down | Valkey   | 30 minutes                                           |
| The listening test's vote totals       | Postgres | For good ([database](database.md))                   |
| Issued pairs and rounds                | Valkey   | An hour, or until a pair is answered                 |
| Per-client pair and vote limits        | Valkey   | A minute; an hour                                    |

- **Renders are kept for good.** A render is deterministic (the worker seeds its noise), so the
  same curves in the same voice from the same model always sound the same. Each is
  `renders/<release tag>/<sha256 of worker image, voice, variant and curves>.flac`. A new model changes
  the tag, a new worker image (inference code changed without a new model) the hash, and changed
  conversion code the curves, so stale audio is never served. An unchanged worker is not rebuilt
  ([deployment](deployment.md)), so its digest, and the renders it made, last.
  - A request for a kept render is answered `completed` at once, with no endpoint job and nothing
    taken from the limits. Its audio is served by the API, behind the same basic auth.
  - When the API starts it deletes every `renders/<tag>/` whose tag is not deployed. A 90-day
    lifecycle rule removes anything left behind. The volume's size (10 GiB) caps the rest.
- **Limits hold across replicas.** Valkey checks a client's rate, the day's count and whether the
  render is already under way, and records the new job, in one script, which it runs alone. Any
  replica can answer for any job; one at a time asks Runpod about it.
- **Failure:**
  - With RustFS unreachable, renders still run. Their audio is held in Valkey for 30 minutes
    instead.
  - With Valkey unreachable, every render request answers `503`: nothing renders without its
    spend limits. Voices, melodies and the curves of voices without a model still work.
  - With Postgres unreachable, only voting stops.
- Neither Valkey nor RustFS is backed up: losing RustFS costs re-renders, and losing Valkey the
  day's count and the jobs under way. Valkey appends every write to disk, so a restart keeps both.
  Postgres is backed up nightly ([restore](../../runbooks/database-restore.md)).

Uploaded files are not persisted. The Runpod key never reaches the browser.
