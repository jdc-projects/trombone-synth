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
  Keep them current as [dependency updates](#dependency-updates) describes.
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
`host-gateway`. Declare every Turborepo task input, so a cache hit is never stale.
CI runs on pull requests only. A pull request can restore only caches saved on `trunk`, so on each
push to `trunk` `cache-warm.yml` runs the unit, Python and mutation tests to cache them. Builds, lint,
type checks and the browser tests keep no Actions cache, and npm keeps none: on the runners
restoring and saving them takes as long as the work they save.
Pull Docker Hub images through `mirror.gcr.io`: the runners share one address and otherwise hit the
anonymous pull limit.

## Dependency updates

Dependabot (`.github/dependabot.yml`) opens the pull requests. They pass the same required checks
and are squash-merged after review like any other; nothing merges itself.

- **Security updates** come as soon as an advisory is published, one pull request per ecosystem,
  apart from version updates.
- **Version updates** come weekly, after a week's cooldown, so a release withdrawn within days
  never reaches `trunk`. Each ecosystem's minor and patch updates share one pull request; each
  major has its own. Ranges stay at their majors, so an update within one moves only the lockfile.
- **The worker's dependencies** (uv, and `apps/model/Dockerfile`) come monthly: each update means a
  new worker image, a new Runpod endpoint and a new listening pool. A PyTorch update, version or
  security, comes alone; update the training pod's image in `infra/images/pinned.dockerfile` with
  it.
- **Versions that move together** fail a test until they match: uv in the worker's Dockerfile,
  CI's setup action and the training pod (`apps/model/pod/train.sh`, with its checksum); and the
  Postgres in `infra/compose.yaml` and the deployed one. Update the rest in the same pull request.
- **Images pinned outside Dockerfiles and Compose** (the lint and security tools, the training
  pod, the database) live in `infra/images/pinned.dockerfile`, which the scripts and OpenTofu read
  and Dependabot updates. Name Docker Hub images there as on Docker Hub: the mirror lists only the
  tags someone has pulled through it. The Dockerfiles and Compose name their popular images
  through the mirror, which lists new tags soon after release.
- **What Dependabot cannot update** (runtimes, the uv and OpenTofu CLIs in CI, Opengrep, the
  homelab modules) is listed in `scripts/src/pins.ts`. Each records when it was last confirmed
  current; a weekly workflow fails once one goes unconfirmed for 90 days. To confirm one, update
  it everywhere listed if a newer release exists, then set its date (`npm run pins` checks).
- **To hold back a major**, add an `ignore` entry for it in `.github/dependabot.yml` with the reason
  beside it, linking a decision record where there is one.

## Accepted vulnerabilities

Trivy fails on a HIGH or CRITICAL finding that has a fix. When the fix exists upstream but cannot
be installed yet (the distribution has not shipped the package), and nothing of ours reaches the
vulnerable code, the finding may be accepted in `.trivyignore.yaml`:

- First check that it cannot be upgraded away, and search the apps, images, probes and scripts
  for any use of the affected code. If anything uses it, fix or remove that instead.
- Each entry names the one finding and, in `purls`, the packages it covers; says in `statement` why
  it is safe and what it waits for; and sets `expired_at` at most 30 days ahead (`npm run accepted`
  checks). The weekly check fails once one expires, as Trivy then does: upgrade, or check again and
  renew.
- CI tries a change to `.trivyignore.yaml` or the scan's scripts on the web and API images only. Try
  it on the worker too, with `SCAN_IMAGES=all npm run security:trivy`.
- Never accept a finding to get past a deadline, nor one in code we call.
