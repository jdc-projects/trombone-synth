# Training

Training runs on a short-lived Runpod pod and publishes its result as a
[model release](../data/model-artefacts.md).

## Triggers

| Trigger        | Command                                                               | Behaviour                                                               |
| -------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Local          | `npm run train` (`train:professional`, `train:mine`)                  | Waits, then updates `models.lock.json` locally; no PR                   |
| GitHub Actions | Manual dispatch only, with a model selector (all, professional, mine) | Starts the pod and exits; the lockfile change arrives as a pull request |

Both train the default [variant](model.md#variants) unless told otherwise: `--variant <variant>`,
repeated for several, or the workflow's variant selector. Each variant of each model is its own
run, on its own pod (`trombone-synth-train-<model>[-<variant>]`), so variants train side by side.

## Flow

```mermaid
sequenceDiagram
  participant L as Launcher (TypeScript)
  participant P as Pod
  participant G as GitHub
  L->>L: clean and pushed? balance ok? release already exists?
  L->>P: create pod (Runpod REST API v2)
  P->>G: clone the commit
  P->>P: fetch data, extract features, train (time-limited)
  P->>G: create release with model and metrics
  P->>P: terminate itself
  G-->>L: release published (lockfile updated or PR raised)
```

- The pod uses a stock Runpod PyTorch image, pinned by digest, on secure cloud. It installs uv by
  checksum and the locked environment with PyTorch's CUDA build at the commit
  (`apps/model/pod/train.sh`).
- The release token and the termination key reach the pod as Runpod secrets, so the pod's
  environment, which anyone who can read pods sees, holds only placeholders.
- A release-published workflow raises a pull request for every model release. It appends the run
  to the experiment log and, for deployable runs started from GitHub Actions, updates the
  lockfile. The pod needs permission to create releases, not to open pull requests.
- The pod publishes a draft and makes it public only once every asset is attached.

| Run                           | Release tag                | Kind       | Lockfile |
| ----------------------------- | -------------------------- | ---------- | -------- |
| Full, all steps               | `model-<model>-<hash>`     | Release    | Yes      |
| Full, stopped at its deadline | `…-partial-<launch>`       | Prerelease | No       |
| `--smoke`                     | `…-smoke`, replaced        | Prerelease | No       |
| `--dev`                       | `…-dev-<commit>`, replaced | Prerelease | No       |

## Rules

| Rule             | Detail                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Reproducible     | Refuse a commit with uncommitted or unpushed changes                                                        |
| `--dev`          | Lifts that rule by pushing a snapshot of the working tree to a temporary branch; never updates the lockfile |
| Idempotent       | Skip a full run if a release exists for the same code, config and data hash; refuse while one is training   |
| Cheap test first | `--smoke` runs the whole path for a few steps on a cheap GPU before any full run                            |
| Balance          | Read before launching; refuse below the floor in [budget](../operations/budget.md)                          |

## Never leave a pod running

A pod whose command exits may be restarted and keeps billing, so it must be **terminated**, not
merely stopped by the process ending.

| Limit                | Smoke run | Full run |
| -------------------- | --------- | -------- |
| Deadline from launch | 20 min    | 4 h      |

A full run's deadline is sized to its variant: 4 h for the default, the larger and the second
seed, 6 h for the longer and 9 h for the larger and longer. The default trains in under an hour on
the full-run GPUs; three times the steps take about three times as long, and the larger network
about half as long again a step. A smoke run keeps its 20 minutes whatever the variant.

1. The launcher passes an absolute deadline, so a restart cannot start a fresh timer. Training
   stops early enough to leave time for the metrics and publishing (4 min for smoke, 20 min
   otherwise).
2. The first thing the pod does (`apps/model/pod/bootstrap.sh`, sent inline), before cloning or
   installing, is set a trap that terminates it on any exit or signal, trying the pod's own key
   and then the training key. It enforces the deadline with a hard `timeout`. It terminates at
   once if it starts after the deadline or after a previous attempt: the attempt is marked on a
   10 GB host volume, which outlives a container restart and is deleted with the pod.
3. A scheduled workflow, every 15 minutes, terminates project pods (named
   `trombone-synth-train-*`) past their deadline. The v2 API has no pod expiry to add.
4. The same workflow fails when the balance drops below the [thresholds](../operations/budget.md#thresholds).

The reaper runs on the homelab, so the final bound is the prepaid balance: automatic
top-up stays off.

Each run records settings, GPU, duration, cost and result.
