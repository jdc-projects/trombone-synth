# 0008: Model storage and delivery

**State:** decided

## Context

Trained models must be versioned, referenced from a lockfile and available to the endpoint and API.

## Decision

Publish to GitHub Releases. At deploy time, bake weights into the worker image and give manifests to the API.

## Options

| Option                 | Pros                                                | Cons                                            |
| ---------------------- | --------------------------------------------------- | ----------------------------------------------- |
| Release + baked image  | No download at cold start; image tag pins the model | Image rebuild per model                         |
| Download at cold start | Smaller image                                       | Slower cold starts; worker needs a GitHub token |
| Runpod network volume  | No rebuild                                          | Ongoing storage cost; pins a data centre        |
