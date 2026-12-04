# 0022: The listening pool is built by a Kubernetes job

**State:** decided.

## Context

The listening test plays short clips of the same passages from every source. The clips depend on
the deployed models, so they must be made again whenever the models change, and the model clips
must be rendered on the Runpod endpoint, as the app's renders are, so they sound as the app does.
Rendering, cutting and loudness-matching about fifty melodies takes minutes, mostly waiting for
the endpoint. The API is TypeScript; the worker's Python is kept to inference.

## Decision

A Kubernetes job, from the API's image, runs the pool build in TypeScript with the API's own render
code, once for each deploy, and stores the pool in RustFS
([listening test](../specs/architecture/listening-test.md#building-it)). The local stack runs the
same build.

## Options

| Option                                      | Pros                                                                                          | Cons                                                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Kubernetes job from the API's image         | Runs only when a deploy needs it; nothing idle; retries and logs; the migration job's pattern | A failure shows on the job, not in the app                                                                                 |
| BullMQ queue, worked by the API's replicas  | Progress and retries in Valkey; no new resource                                               | A new dependency; minutes of audio work inside the replicas that serve requests                                            |
| Knative service, triggered through Eventing | Scales to zero                                                                                | No equivalent in the local stack or CI; its Redis source is alpha; built for short requests, not a batch of minutes        |
| Clips committed to the repository           | No build at deploy                                                                            | Out of date as soon as the models change; large binaries in git; rendered on a laptop, not the endpoint the app renders on |
