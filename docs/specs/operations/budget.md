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

| Balance    | Effect                                    |
| ---------- | ----------------------------------------- |
| Below $170 | Warning alert                             |
| Below $150 | Critical alert; training refuses to start |
| Below $100 | API refuses new renders                   |

## Rules

- The endpoint scales to zero, never has active workers and has a low maximum
  ([inference](../architecture/inference.md#endpoint-settings)).
- Training pods terminate themselves; smoke run before any full run
  ([training](../architecture/training.md)).
- Check the balance before paid work and log what each step cost. The README reports the total.
- Never create other billable Runpod resources (network volumes, persistent pods) without
  recording why. Each training pod has a 10 GB host volume, for its restart guard, which goes with
  the pod ([training](../architecture/training.md#never-leave-a-pod-running)).
- `npm run runpod:balance` reads the balance.
