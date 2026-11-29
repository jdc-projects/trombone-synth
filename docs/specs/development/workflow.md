# Workflow and conventions

## Tickets

GitHub issues, each a full vertical slice (web, API, worker, infrastructure, monitoring, tests)
once the initial scaffolding allows. Sections, in order: **Context**, **Description**, **Detail**
(only when needed), **Tests** (not exhaustive), **Acceptance criteria**, **References**.

## Changes

- Everything reaches `trunk` through a pull request; stack them with `gh stack` where useful.
- Gates pass locally before the PR and again in CI.
- Each PR gets an adversarial review; relevant findings are fixed before merge.
- Documentation is checked and updated in the same change. A spec change the code does not meet
  gets a ticket.

## Conventions

- Use the latest stable or LTS versions, checked at the time, not remembered.
- Pin packages to major versions (`^16`); below 1.0 pin to the minor (`^0.35`). Tool images,
  binaries and actions are the exception: pin them exactly, by digest, checksum or commit SHA.
- Prefer well-used, well-supported libraries to custom code.
- TypeScript for utilities unless there is a strong reason not to.
- npm scripts are hierarchical: `x` runs every `x:*`. Turn repeated commands into scripts.
- Comments explain why, never current state or work in progress.
- Do not repeat information; reference it.
- Keep it simple; write one line where one will do.
- Verify facts by reading, searching or running, not from memory.

## Continuous integration

GitHub Actions on `self-hosted` runners: Kubernetes pods from an `actions-runner` image with a
Docker-in-Docker sidecar that shares the pod's network. Containers reach servers on the runner via
`host-gateway`. Use caching throughout (npm, Turborepo), declaring every task input so a cache hit
is never stale.
Pull Docker Hub images through `mirror.gcr.io`: the runners share one address and otherwise hit the
anonymous pull limit.
