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

## Lockfile

`models.lock.json` at the repository root names the release each model is deployed from, with a
checksum per asset:

```json
{ "version": 1, "models": { "professional": null, "mine": null } }
```

`null` means not trained yet. Only [training](../architecture/training.md) changes it.
