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
| `POST /api/v1/renders/lookup`                  | The kept render of a library id or uploaded file, if there is one  |
| `GET /api/v1/renders/kept`                     | The library melodies rendered in a voice and variant               |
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

Two lookups never start a render, so cost nothing and take nothing from the limits
([0023](../../decisions/0023-kept-render-record.md)):

- `POST /api/v1/renders/lookup` takes the body of `POST /api/v1/renders` and answers `200` with
  what it would give for a kept render (the curves and the completed job), or `null` when the
  render is not kept or the voice's variant has no deployed model. It asks the record of kept
  renders, then RustFS whether a render the record has is there; without an answer from the
  record, it asks RustFS alone. It refuses what `POST /api/v1/renders` refuses, and answers `503`
  while Valkey is unreachable.
- `GET /api/v1/renders/kept?voice=…&variant=…` answers with the library melodies whose render in
  that voice and variant (the default if left out) the record has; none for a variant with no
  deployed model, and `503` while Postgres is unreachable.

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
| The record of finished renders         | Postgres | As long as the renders are kept                      |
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
- **Kept renders are recorded.** Postgres records each kept render by its model tag and hash, and
  when it was written, so the app can say which renders are kept without asking RustFS for each
  ([database](database.md)). A row is added once a render is kept, by the API or the listening
  pool job. When the API starts, after deleting the renders of tags no longer deployed, it forgets
  their rows and makes the rows of each deployed tag match RustFS's listing, keeping rows written
  while it reads. RustFS removes renders without telling the record (the lifecycle rule counts
  from when each was written, and a full volume keeps nothing), so a row older than 89 days is not
  counted, and a render the record has is looked for in RustFS before it is served as kept.
- **Limits hold across replicas.** Valkey checks a client's rate, the day's count and whether the
  render is already under way, and records the new job, in one script, which it runs alone. Any
  replica can answer for any job; one at a time asks Runpod about it. Its lock on a job is a lease
  it renews while it asks: a replica that stops, whether shut down or crashed, holds up a render for
  10 s at most, and another replica then takes it over at its next status request.
- **A job stays with its endpoint.** The job records which endpoint took it, and is followed and
  cancelled there, so a render under way outlives a deploy that moves the API to another endpoint.
- **Failure:**
  - With RustFS unreachable, renders still run. Their audio is held in Valkey for 30 minutes
    instead. Asking RustFS whether it keeps a render waits 2 s at most; keeping a render, or
    reading one it keeps, waits up to 10 s, so a slow store delays a render rather than losing it.
  - With Valkey unreachable, every render request answers `503`: nothing renders without its
    spend limits. Voices, melodies and the curves of voices without a model still work. Valkey
    never evicts, so the limits cannot be lost. When full it refuses writes, and render requests
    answer `503` until keys expire and make room: no job starts, one that had already reached
    Runpod is cancelled, and a render under way is not followed meanwhile. Runpod's own policy
    bounds that render (2 minutes running, dropped if not started within 15), but its result may
    be lost.
  - With Postgres unreachable, voting stops and `GET /api/v1/renders/kept` answers `503`. Renders
    are still kept but not recorded (counted in `render_index_failures_total`), and the lookup asks
    RustFS alone.
- Neither Valkey nor RustFS is backed up: losing RustFS costs re-renders, and losing Valkey the
  day's count and the jobs under way. Valkey appends every write to disk, so a restart keeps both.
  Postgres is backed up nightly ([restore](../../runbooks/database-restore.md)).

Uploaded files are not persisted. The Runpod key never reaches the browser.
