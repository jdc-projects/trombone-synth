# 0025: An endpoint for each worker image

**State:** decided. Supersedes [0024](0024-terminate-old-workers.md).

## Context

Changing an endpoint's image has Runpod replace its workers one by one. That takes 5 to 17 minutes
and sometimes stops part way, and until it is done old workers still take requests, so the deploy
had to wait for it. 0024 had the deploy terminate the workers left, which treats the symptom, can
lose a render and needs the training key. The endpoint and its workers are the only things a deploy
changed in place that it could not finish by itself.

## Decision

Each worker image has its own endpoint, replaced with OpenTofu's `create_before_destroy`. The deploy
creates the new endpoint, has it render with every deployed model, moves the app to it, waits for
the old one's renders to finish and deletes it. A render is followed on the endpoint that took it.
If a step fails, the app stays on the endpoint it uses, which a later deploy deletes only once it
has moved the app.

Up to two endpoints exist during a deploy, with two workers each at most, so the bound on spending
doubles for that time. An endpoint that fails its check is left with a maximum of no workers.

## Options

| Option                                | Pros                                                                                                                      | Cons                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| A new endpoint for each image         | No old workers to replace; a bad image never reaches the app; models can be removed safely; no key for pods in the deploy | Twice the maximum workers during a deploy; renders must be followed across it                   |
| Two lasting endpoints, live and spare | Going back is quick                                                                                                       | Something must record which is live; the spare's workers are replaced in place, so it can stall |
| Replace in place, terminate old ones  | One endpoint ([0024](0024-terminate-old-workers.md))                                                                      | Works around Runpod; can lose a render; the deploy holds the training key                       |
| The provider's `wait_for_ready`       | No script                                                                                                                 | Waits for the minimum workers, which is 0 here, and does not look for old workers               |
