# 0024: The deploy terminates old workers Runpod leaves in place

**State:** superseded by [0025](0025-endpoint-per-image.md).

## Context

The deploy updates the app only once every Runpod worker runs the new image
([inference](../specs/architecture/inference.md#deploying-a-new-image)). Runpod documents that it
replaces workers without a job at once. In practice it replaces them one by one over 5 to 17
minutes, and sometimes stops: two deploys failed at the 30-minute limit on 2026-12-07, and another
was stuck on 2026-12-24 with three old workers left, one new worker ready and the next throttled,
waiting for a GPU. Terminating the three by hand cleared them in seconds. It looks as if each old
worker waits for a new one to start, which a shortage of GPUs prevents; Runpod does not document
this.

A worker is a pod with the same id, and only a key with `pods:write` may terminate one. The deploy
key has no such scope, and Runpod cannot limit it to one endpoint's pods.

## Decision

After 5 minutes the deploy terminates old workers that are scaled down, one every 30 seconds, while
a worker on the new image can take requests. It stops if that worker loses its GPU, so a time with
no worker able to render is less likely, though still possible, as at any other time. A worker with
an uptime counts as up unless it is unhealthy, as Runpod's statuses do not show jobs while it cannot
read the job queue. It uses the training key for that call alone, and takes the ids only from the
endpoint's own list of workers, so it cannot reach a training pod. A job that an old worker takes
between the last check and its end may be lost; the user can render again.

## Options

| Option                                  | Pros                                                            | Cons                                                                                               |
| --------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Terminate them with the training key    | No key gains a scope; the key is already used by workflows here | The deploy job holds a second Runpod key, which could terminate training pods                      |
| Give the deploy key `pods:write`        | One key in the deploy                                           | The key can then create and terminate pods, wherever it is held                                    |
| Set the maximum workers to 0, then back | The deploy key can do it                                        | Stops every worker, new ones too, so renders wait; documented only before an update                |
| Wait only when the models change        | Most deploys would not wait                                     | Does not help when they do; the listening pool and changes to the request schema need the wait too |
| A longer limit                          | No code                                                         | The workers left showed no sign of going                                                           |
