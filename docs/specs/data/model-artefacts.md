# Model artefacts

Each successful training run publishes a GitHub Release tagged
`model-<professional|mine>[-<variant>]-<hash>`: the first 16 hex digits of the SHA-256 of the
code, config and data hashes. The default [variant](../architecture/model.md#variants) names no
variant, as releases did before there were variants. The code hash covers the Python files under
`apps/model/src`, `pyproject.toml` and `uv.lock`; the config hash, the config file and the
variant's file after it, so no two variants share a release; the data hash is the
[dataset's](features.md#splits). A smoke run's tag ends in `-smoke`, so it never stands in for a
full run. The weights file carries the config it was trained with, so it loads on its own, and
`run.json` names the variant (a release without one is the default).

| Asset               | Content                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `model.safetensors` | Weights                                                                                                        |
| `manifest.json`     | Everything a consumer needs (below)                                                                            |
| `run.json`          | Settings, GPU, duration and cost from launch, metrics, whether all steps ran, commit, data file list and split |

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

`models.lock.json` at the repository root names the release each variant of each model is
deployed from, with a checksum per asset:

```json
{
  "version": 2,
  "models": {
    "professional": { "default": { "tag": "model-professional-…", "assets": { "…": "sha256:…" } } },
    "mine": {}
  }
}
```

A variant that is left out is not trained yet, and the app does not offer it; a model with no
default leaves its voices without a model and none of its other variants fetched. Only [training](../architecture/training.md) changes it,
and each release must sit under the model and variant its tag names. `npm run models` fetches the
default into `apps/model/models/<model>/` and every other variant into `<model>-<variant>/`, the
second seed included: it is deployed to the endpoint for the listening test, though the app never
offers it. Until a voice's model is deployed, the API
converts melodies with provisional manifests of typical tenor trombone values
(`apps/api/src/voices/provisional-manifests.ts`), so the conversion can be seen working first.
