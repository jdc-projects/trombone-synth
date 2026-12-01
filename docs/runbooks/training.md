# Training

## Context

Paid: follow [Runpod setup](runpod-setup.md) first and the [budget](../specs/operations/budget.md)
rules throughout. How it works: [training](../specs/architecture/training.md).

## Execution

1. `npm run runpod:balance`. Refuse to continue below $150.
2. Smoke run first, from a clean, pushed commit: `npm run train:professional -- --smoke`, or the
   **Train** workflow with _smoke_ ticked. Add `--dev` to try uncommitted changes. Run from a
   branch that is not yet merged, the reaper workflow is not running, so run locally, where the
   command waits and terminates an overrunning pod itself.
3. When it publishes, check the release and that the pod is gone (Runpod console, or
   `npm run runpod:reap`, which reports overdue pods).
4. Full run: the same without `--smoke`. Locally the command waits (up to 4 h) and updates
   `models.lock.json`; from the workflow, the lockfile arrives as a pull request.
5. Merge the pull request that records the release in the experiment log. A run that fails
   publishes nothing; the waiting command prints its estimated cost.
6. Once the new `models.lock.json` is on trunk, `npm run evaluate` refreshes the README's results
   (no Runpod spend: it renders on this machine). Reread the commentary beside the tables and
   commit both.

## Validation

- The release is published, the pod is terminated, and `runpod:balance` has dropped by about the
  run's `costUsd`.
- Running the same full command again prints `already published; nothing to do`.
