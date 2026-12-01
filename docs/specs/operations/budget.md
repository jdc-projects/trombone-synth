# Budget

**$200 of Runpod credit** must cover development, training and reviewers using the demo afterwards.
Running out is a serious failure. **Aim to spend well under $50.**

| Use                                 | Planned ceiling |
| ----------------------------------- | --------------- |
| Pipeline development and smoke runs | $5              |
| Full training runs                  | $20             |
| Serving, including reviewers        | $15             |
| Reserve                             | $10             |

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
- Log the cost of each training pod (smoke runs included) and of any new kind of billable
  resource, such as a temporary endpoint for a benchmark, in the [cost log](../../logs/cost-log.md).
  Check the balance before and after to measure it.
- Routine serving is not logged step by step: deploy smoke renders, demo use and tests against the
  deployed endpoint cost cents, and the render limits and thresholds below bound them. The total
  spent is the starting $200 less the current balance; the README reports it.
- Never create other billable Runpod resources (network volumes, persistent pods) without
  recording why. Each training pod has a 10 GB host volume, for its restart guard, which goes with
  the pod ([training](../architecture/training.md#never-leave-a-pod-running)).
- `npm run runpod:balance` reads the balance.

Only training and its workflows read the balance. Serving is bounded instead by the API's
[render limits](../architecture/api.md#limits-and-protection): at most 100 renders a day, each a
few seconds of a scale-to-zero GPU worker, plus its idle timeout.
