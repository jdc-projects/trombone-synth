# Model

Python package for the training data (`python -m trombone_model.data`), synthesiser
(`trombone_model.synth`), training (`python -m trombone_model.training`) and the Runpod worker
(`python -m trombone_model.serving`). Run checks from the root with `npm run lint`, `typecheck`
and `test:python`.

Train on this machine, building the dataset first if needed, into `data/runs/<tag>/release/`:

```bash
npm run fit -w @trombone-synth/model -- professional --smoke   # a few steps; drop --smoke for all
```

`uv sync` installs PyTorch's CPU build. The training pod installs the CUDA one with
`uv sync --locked --no-group cpu --group cuda` and then runs with `uv run --no-sync` and
`--device cuda`: a plain `uv run` would put the CPU build back, and `--device cuda` fails rather
than train on the CPU. `--tag` prints the release tag a run would publish, without training.

Design: [model](../../docs/specs/architecture/model.md),
[inference](../../docs/specs/architecture/inference.md),
[training](../../docs/specs/architecture/training.md),
[features](../../docs/specs/data/features.md).
