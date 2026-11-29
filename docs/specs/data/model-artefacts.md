# Model artefacts

Each successful training run publishes a GitHub Release tagged
`model-<professional|mine>-<hash>`, where the hash covers the model code, configuration and data.

| Asset               | Content                                                                  |
| ------------------- | ------------------------------------------------------------------------ |
| `model.safetensors` | Weights                                                                  |
| `manifest.json`     | Everything a consumer needs (below)                                      |
| `run.json`          | Settings, GPU, duration, cost, metrics, commit, data file list and split |

## Manifest

| Field                                          | Content                                                                                             |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `schemaVersion`, `model`                       | Contract version; `professional` or `mine`                                                          |
| `sampleRate`, `frameRate`                      | Signal settings                                                                                     |
| `codeHash`, `configHash`, `dataHash`, `commit` | Provenance                                                                                          |
| `voices[]`                                     | `id`, lowest and highest note, loudness range, silence floor, attack, release and transition shapes |

The schema is `manifestSchema` in `packages/contracts`. A shape is a duration and a list of
progress values from 0 (where the change starts) to 1 (where it ends), sampled evenly over that
duration. The tongued transition also gives the shortest gap left before a tongued note. A range
spans at least an octave, so any note can be moved into it.

## Lockfile

`models.lock.json` at the repository root names the release each model is deployed from, with a
checksum per asset:

```json
{ "version": 1, "models": { "professional": null, "mine": null } }
```

`null` means not trained yet. Only [training](../architecture/training.md) changes it. Until a
voice's model is deployed, the API converts melodies with provisional manifests of typical tenor
trombone values (`apps/api/src/voices/provisional-manifests.ts`), so the conversion can be seen
working first.
