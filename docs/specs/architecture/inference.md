# Inference

One Runpod serverless endpoint serves both models. Its worker validates the request, runs the
model and returns audio.

## Worker contract (version 1)

| Direction | Fields                                                                    |
| --------- | ------------------------------------------------------------------------- |
| Input     | `version`, `voice`, `f0Hz[]`, `loudnessDb[]` (equal length, at most 60 s) |
| Output    | `audioFlacBase64`, `sampleRate`, `modelVersion`                           |
| Error     | `error` (message)                                                         |

The input schema is generated from `packages/contracts` and used by both sides. FLAC keeps the
response within Runpod's payload limits.

## Request flow

```mermaid
sequenceDiagram
  participant W as web
  participant A as api
  participant R as Runpod endpoint
  W->>A: POST /api/v1/renders
  A->>A: MIDI to curves (or cache hit)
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

| Setting                  | Value                                                                           | Why                                                                |
| ------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Active (minimum) workers | **0, always**                                                                   | Scale to zero                                                      |
| Maximum workers          | 2                                                                               | Bounds spend                                                       |
| Idle timeout             | 30 s                                                                            | Covers a user trying several voices without paying for long idling |
| Execution timeout        | 120 s                                                                           | Stops a hung request                                               |
| FlashBoot                | On                                                                              | Shorter cold starts                                                |
| Hardware                 | The cheapest option that renders a 60 s melody comfortably, chosen by benchmark | Cost                                                               |

Model weights are baked into the worker image, so a cold start downloads nothing extra.
The Runpod SDK's local server runs the same handler for development and tests.
