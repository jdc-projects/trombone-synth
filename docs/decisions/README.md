# Decision records

Write one when several options were considered. Records are immutable: to change a decision, or to
settle an `open` one, add a new record that supersedes it and update the index here.

Format: **State** (`open`, `decided` or `superseded`), **Context**, **Decision** (when decided),
**Options** with pros and cons.

| #                                            | Decision                                                     | State                                            |
| -------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| [0001](0001-repository-visibility.md)        | Repository private during development                        | decided                                          |
| [0002](0002-subdomain-with-path-routing.md)  | Subdomain with path routing                                  | decided                                          |
| [0003](0003-python-boundary.md)              | Python for training and the inference worker only            | decided                                          |
| [0004](0004-geoblock.md)                     | No geoblock                                                  | decided                                          |
| [0005](0005-typescript-and-eslint-majors.md) | TypeScript 6 and ESLint 9                                    | decided                                          |
| [0006](0006-guardrail-tools.md)              | Guardrail tools from pinned containers                       | decided                                          |
| [0007](0007-sample-rate.md)                  | 48 kHz synthesis                                             | decided                                          |
| [0008](0008-model-delivery.md)               | Models in GitHub Releases, weights baked into the worker     | decided                                          |
| [0009](0009-training-pod.md)                 | Stock training image; lockfile PR raised on release          | decided                                          |
| [0010](0010-asynchronous-rendering.md)       | Asynchronous rendering                                       | decided                                          |
| [0011](0011-inference-hardware.md)           | Inference hardware                                           | superseded by [0017](0017-gpu-inference.md)      |
| [0012](0012-pitch-tracker.md)                | Pitch tracker                                                | superseded by [0019](0019-pitch-tracker.md)      |
| [0013](0013-midi-library.md)                 | `midi-file` for reading and writing MIDI                     | decided                                          |
| [0014](0014-sampled-trombone.md)             | `spessasynth_core` with the FluidR3 trombone                 | decided                                          |
| [0015](0015-curves-chart.md)                 | Recharts for the curves chart                                | decided                                          |
| [0016](0016-midi-upload.md)                  | MIDI uploads as base64 in JSON                               | decided                                          |
| [0017](0017-gpu-inference.md)                | Inference on the 16 GB GPU tier                              | superseded by [0026](0026-gpu-pools.md)          |
| [0018](0018-web-interface.md)                | Tailwind CSS and React Aria Components for the web interface | decided                                          |
| [0019](0019-pitch-tracker.md)                | pYIN for pitch tracking                                      | decided                                          |
| [0020](0020-vote-storage.md)                 | Vote totals in Postgres, through Prisma                      | decided                                          |
| [0021](0021-no-daily-render-cap.md)          | No daily render cap                                          | decided                                          |
| [0022](0022-listening-pool-job.md)           | The listening pool is built by a Kubernetes job              | decided                                          |
| [0023](0023-kept-render-record.md)           | A record of kept renders in Postgres                         | decided                                          |
| [0024](0024-terminate-old-workers.md)        | The deploy terminates old workers Runpod leaves in place     | superseded by [0025](0025-endpoint-per-image.md) |
| [0025](0025-endpoint-per-image.md)           | An endpoint for each worker image                            | decided                                          |
| [0026](0026-gpu-pools.md)                    | Inference on three GPU pools                                 | decided                                          |
