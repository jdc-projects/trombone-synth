# Budget

**$200 of Runpod credit** must cover development, training and reviewers using the demo afterwards.
Running out is a serious failure. **Aim to spend well under $50.**

| Use                                 | Planned ceiling |
| ----------------------------------- | --------------- |
| Pipeline development and smoke runs | $5              |
| Full training runs                  | $20             |
| Serving, including reviewers        | $15             |
| Reserve                             | $10             |

Full training includes the [model variants](../architecture/model.md#variants): each model's
longer, larger and larger-and-longer variants and a second seed of the default, about $5 a model
from the default's $0.40–0.45 a run, three times the steps for the longer and about half as long
again a step for the larger. Each variant's deadline bounds its pod
([training](../architecture/training.md#never-leave-a-pod-running)).

## Thresholds

| Balance    | Effect                                                   |
| ---------- | -------------------------------------------------------- |
| Below $170 | Warning: the reaper workflow fails, which GitHub reports |
| Below $150 | Critical: likewise, and training refuses to start        |

## Rules

- The endpoint scales to zero, never has active workers and has a low maximum
  ([inference](../architecture/inference.md#endpoint-settings)).
- Training pods terminate themselves; smoke run before any full run
  ([training](../architecture/training.md)).
- Spending is not logged step by step: costs have proved low, and the endpoint's maximum workers
  bound serving (below). The total spent is the starting $200 less the current balance. Each training
  run's own cost is in its `run.json` and the [experiment log](../../logs/experiment-log.md).
- Never create other billable Runpod resources (network volumes, persistent pods) without
  recording why. Each training pod has a 10 GB host volume, for its restart guard, which goes with
  the pod ([training](../architecture/training.md#never-leave-a-pod-running)).
- `npm run runpod:balance` reads the balance.

Only training and its workflows read the balance. Nothing stops serving at a balance: its hard
bound is the endpoint's two workers at most, about $54 a day if both were kept busy around the
clock on the dearest GPU ([0026](../../decisions/0026-gpu-pools.md)), and twice that while a deploy has two
endpoints ([0025](../../decisions/0025-endpoint-per-image.md)). New renders go to only one of them,
and one left by a failed deploy either may have no workers or is idle. The API's
[render limits](../architecture/api.md#limits-and-protection) keep it far below that in use: each
client may start 6 renders a minute, each a few seconds of a scale-to-zero GPU worker, plus its
idle timeout. Valkey counts
them for every API replica together, and the API renders nothing while it cannot reach Valkey. A
render is kept until its model changes, so a melody already rendered in a voice costs nothing
again. The listening test's clips are rendered once per set of released models, about a hundred
short renders, outside the per-client limit.
