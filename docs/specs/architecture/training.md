# Training

Training runs on a short-lived Runpod pod and publishes its result as a
[model release](../data/model-artefacts.md).

## Triggers

| Trigger        | Command                                                               | Behaviour                                                               |
| -------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Local          | `npm run train` (`train:professional`, `train:mine`)                  | Waits, then updates `models.lock.json` locally; no PR                   |
| GitHub Actions | Manual dispatch only, with a model selector (all, professional, mine) | Starts the pod and exits; the lockfile change arrives as a pull request |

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

- The pod uses a stock Runpod PyTorch image and installs the locked environment at the commit.
- A release-published workflow raises the lockfile PR for runs started from GitHub Actions, and
  appends the run to the cost and experiment logs. The pod needs permission to create releases,
  not to open pull requests.

## Rules

| Rule             | Detail                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Reproducible     | Refuse a commit with uncommitted or unpushed changes                                                        |
| `--dev`          | Lifts that rule by pushing a snapshot of the working tree to a temporary branch; never updates the lockfile |
| Idempotent       | Skip if a release exists for the same code, config and data hash                                            |
| Cheap test first | `--smoke` runs the whole path for a few steps on a cheap GPU before any full run                            |
| Balance          | Read before launching; refuse below the floor in [budget](../operations/budget.md)                          |

## Never leave a pod running

A pod whose command exits may be restarted and keeps billing, so it must be **terminated**, not
merely stopped by the process ending.

| Limit                | Smoke run | Full run |
| -------------------- | --------- | -------- |
| Deadline from launch | 20 min    | 4 h      |

1. The launcher passes an absolute deadline, so a restart cannot start a fresh timer.
2. The first thing the pod does, before cloning or installing, is set a trap that terminates it on
   any exit. It enforces the deadline with a hard `timeout`, and terminates at once if it starts
   after the deadline or after a previous attempt.
3. A scheduled workflow, every 15 minutes, terminates project pods past their deadline. Use a
   Runpod-side expiry as well if the API offers one.
4. Balance alerts ([observability](../operations/observability.md)).

The reaper and alerts run on the homelab, so the final bound is the prepaid balance: automatic
top-up stays off.

Each run records settings, GPU, duration, cost and result.
