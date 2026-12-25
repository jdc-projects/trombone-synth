# Inference

One Runpod serverless endpoint serves both models. Its worker validates the request, runs the
model and returns audio.

## Worker contract (version 1)

| Direction | Fields                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Input     | `version`, `voice`, `variant` (optional), `f0Hz[]`, `loudnessDb[]` (equal length, at most 60 s), `trace` (optional) |
| Output    | `audioFlacBase64`, `sampleRate`, `modelVersion`                                                                     |
| Error     | `error` (message)                                                                                                   |

The input schema is generated from `packages/contracts` and used by both sides. 16-bit FLAC keeps
the response within Runpod's payload limits (10 MB for `/run`), and the model's level is kept
unless it would clip. `modelVersion` is the release tag the weights came from. A request without a
`variant` is rendered by the default [variant](model.md#variants), as before there were variants;
the API leaves it out for the default, so either side can be deployed first.

The worker (`apps/model/Dockerfile`, `trombone_model.serving`) loads every variant of every model
in `apps/model/models/`, which `npm run models` fills from the lockfile, checking each asset's
digest. Each `run.json` says which variant its weights are.
It renders on a GPU with the CUDA build of PyTorch (`TROMBONE_DEVICE=cuda`: a worker placed without
a usable GPU refuses to start) and reports errors, without the request, to Sentry. Each job is a
`render` span of the trace the API hands it in `trace` (Sentry's `sentry-trace` value), so a render
shows in the trace of the request that asked for it; without one it starts its own. The render's
key is taken before the trace is added, so kept renders are shared as before. A worker older than `trace`
rejects it, so the worker is never rolled back without the API. Locally and in
CI it renders on whatever the machine has.

## Request flow

```mermaid
sequenceDiagram
  participant W as web
  participant A as api
  participant R as Runpod endpoint
  W->>A: POST /api/v1/renders
  A->>A: MIDI to curves
  A->>A: Kept in RustFS? Then 202 completed, no job
  A->>R: run
  A-->>W: 202 id, curves, notes moved
  loop until finished
    W->>A: GET /api/v1/renders/{id}
    A->>R: status (+ health while queued)
    A-->>W: queued / starting / running
  end
  W->>A: GET /api/v1/renders/{id}/audio
```

Asynchronous `run` + `status` lets the app explain cold starts instead of holding a request open.

## Endpoint settings

| Setting                  | Value                                                                                                                              | Why                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Active (minimum) workers | **0, always**                                                                                                                      | Scale to zero                                                      |
| Maximum workers          | 2 (4 over two endpoints during a deploy)                                                                                           | Bounds spend                                                       |
| Idle timeout             | 30 s                                                                                                                               | Covers a user trying several voices without paying for long idling |
| Execution timeout        | 120 s                                                                                                                              | Stops a hung request                                               |
| FlashBoot                | On                                                                                                                                 | Shorter cold starts                                                |
| Hardware                 | One GPU: the 16 GB, 24 GB or RTX 4090 pool, whichever has capacity; CUDA 13.2 or later ([0026](../../decisions/0026-gpu-pools.md)) | GPU availability is why the app uses Runpod                        |

Model weights are baked into the worker image, so a cold start downloads nothing extra.

### Measured

A 60 s melody on the GPU endpoint, 2026-11-30, `model-professional-3d31f3fe4ca214fc` on an RTX
A4500:

| Render | Time before the render starts | Render | Cost (at $0.58 an hour)                                    |
| ------ | ----------------------------- | ------ | ---------------------------------------------------------- |
| Cold   | 10–25 s                       | 1.6 s  | about $0.007 (start, render and the 30 s idle timeout)     |
| Warm   | 0.1 s                         | 0.9 s  | about $0.00015, when it follows another within the timeout |

With every variant baked in, 2026-12-03, on the endpoint's 16 GB and 24 GB tiers (an RTX A4500 and
RTX PRO 6000 slices; Runpod does not say which served each render), a 60 s melody through the
professional model:

| Variant                 | Time before the render starts | Render    |
| ----------------------- | ----------------------------- | --------- |
| Larger and longer, cold | 14 s                          | 2.1 s     |
| Larger and longer, warm | 0.1 s                         | 1.2–1.3 s |
| Default, warm           | 0.1 s                         | 0.8 s     |
| Longer, warm            | 0.1 s                         | 0.9 s     |

The larger network renders well inside the 120 s execution timeout, and the cold start is no longer
than before the variants were added.

A worker on a host that has never pulled the image (the first after a deploy) waits several minutes
more for the ~7 GB image. A hundred renders cost about $0.70, and a render already made is
kept, so serving costs little. The maximum workers are the hard bound
([budget](../operations/budget.md)).

### Deploying a new image

Each worker image has its own endpoint ([0025](../../decisions/0025-endpoint-per-image.md)). A new
image is deployed in this order, by `tofu apply`:

1. **Create** the new endpoint. The app still uses the old one.
2. **Check** it: it must render a second of sound with each deployed model, and each answer must
   name that model's release. The app's own key is used, which proves the key may use the endpoint.
   The first worker pulls the ~7 GB image, so this takes minutes. After 30, or if a render fails,
   the deploy fails and the endpoint's maximum workers are set to 0.
3. **Move** the API to it, and the web app with it.
4. **Drain** the old endpoint: wait until it has had no jobs for a minute, 15 minutes at most, as no
   render lasts longer. A render under way is still followed there
   ([API](api.md#state)).
5. **Delete** the old endpoint.

A deploy that fails before the API has moved leaves the app on the old endpoint, and the next deploy
deletes that one only after moving the app: it is kept until every API replica is seen to be
updated, even when the release deployed again is the one whose rollout failed. The same image tried again reuses its endpoint. The
order suits adding, changing and removing models alike: the app only ever uses an endpoint whose
image holds the models it offers.

A change to the endpoint's settings alone is applied to it in place. Runpod then replaces its
workers in its own time, and the deploy does not wait.

## Locally and in CI

The Runpod SDK's local server runs the same handler for development and tests (`npm run dev`
starts it on port 3002 beside the other apps). With no trained model, `npm run models -- --fixture`
writes untrained stand-ins, which the e2e and load tests use: each model's default, and the
professional model's longer variant, so a variant renders end to end. The local server differs from
Runpod in two ways the API allows for: `status` is a POST that runs the job, and a job is
forgotten once its result has been read. Nothing in CI calls a paid service.
