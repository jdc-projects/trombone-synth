# 0009: Training pod setup and lockfile updates

**State:** decided

## Context

The workflow must not wait for training, yet a lockfile PR must follow it. Pods hold credentials and must be cheap to start.

## Decision

Stock Runpod PyTorch image on secure cloud; the pod clones the commit and installs the lockfile. The pod publishes a release; a release-triggered workflow raises the PR.

## Options

| Option                            | Pros                                               | Cons                                                   |
| --------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Stock image, release-triggered PR | No large image pipeline; pod token cannot open PRs | Install time on each run                               |
| Custom training image             | Faster start                                       | Large image to build and scan on homelab runners       |
| Pod opens the PR itself           | One step                                           | Broader token on rented hardware                       |
| Workflow waits for the pod        | Simple                                             | Occupies a runner for the whole run, which is excluded |
