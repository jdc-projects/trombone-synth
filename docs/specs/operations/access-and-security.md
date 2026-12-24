# Access and security

## Access

- The deployed app and API are protected by HTTP Basic auth from the homelab `ingress` module, one
  shared credential and realm, from the first deployment. Reviewers receive the credential
  privately.
- The homelab geoblock is off for this app so reviewers can be anywhere; CrowdSec stays on.
- No authentication locally.

## Secrets

| Secret                | Used by                                                                                                                                                                                                | Scope                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Runpod deploy key     | Deploy workflow                                                                                                                                                                                        | Manage endpoint and registry credential          |
| Runpod runtime key    | api                                                                                                                                                                                                    | Invoke the endpoint                              |
| Runpod training key   | Training launcher, reaper, release workflow, the deploy's [worker rollout](../../decisions/0024-terminate-old-workers.md), and the pod to terminate itself unless Runpod injects a narrower credential | Manage pods and secrets; read billing            |
| GitHub release token  | Training pod                                                                                                                                                                                           | This repository only: contents                   |
| GitHub lockfile token | Lockfile workflow                                                                                                                                                                                      | This repository only: contents and pull requests |
| Image pull token      | Cluster and Runpod                                                                                                                                                                                     | Read packages                                    |
| Cluster credentials   | Deploy workflow                                                                                                                                                                                        | As used by the homelab                           |
| Basic auth credential | Ingress                                                                                                                                                                                                | Reviewers                                        |

Secrets live in GitHub Actions secrets and Kubernetes Secrets, never in the repository. Give each
the narrowest scope the provider allows.

The release token runs on rented hardware and can push to unprotected branches, and `trunk`
deploys with cluster credentials. Keep it short-lived, and protect `trunk` as soon as the plan
allows. On the pod, installing and training run with both credentials removed from their
environment; only the clone, the price lookup, publishing and termination see them. Code running
as root on the pod could still read them from its first process, so a compromised dependency is
the residual risk.

## Repository

The repository is private during development and public for submission. Self-hosted runners are
privileged and inside the home network, so the public repository:

- Requires approval for every outside contributor's workflow run. Workflows trigger on
  `pull_request`, never `pull_request_target`, so a fork's run gets no secrets and a read-only
  token.
- Protects `trunk` with a [ruleset](../../../.github/rulesets/trunk.json): changes only by squashed
  pull request that passes CI and is up to date with `trunk`, no force pushes, no bypass. A push
  to `trunk` deploys without running the gates again, so this is what keeps every deployed tree
  tested.
- Requires actions pinned to a full commit SHA.

Images stay private: container packages keep their own visibility, so the image pull token is
still needed. History is audited before the change.

## Supply chain

Actions are pinned to commit SHAs with least-privilege permissions; tool images and binaries are
pinned by digest or checksum. Gates: Opengrep, Checkov, Trivy (images and lockfiles), zizmor, Gitleaks.

Every image is built, started and scanned before it is pushed, in the deploy. An image whose
inputs (`scripts/src/image-inputs.ts`) match one already pushed is not rebuilt: the deploy reuses
that image, scanned when it was first pushed, by digest. The worker's inputs are only what goes
into it, not the deploy's own scripts, as a new worker image costs a Runpod rollout and a new
listening pool rendered on paid GPUs. CI's security job scans only the images a pull request's
changes reach. Locally Trivy scans the lockfiles alone, as building the worker image downloads
gigabytes; `SCAN_IMAGES=all npm run security:trivy` scans every image too
(`scripts/src/scan-images.ts`). Vulnerabilities disclosed after an image is deployed are caught by
the cluster's Trivy, except in the worker, which runs on Runpod: `worker-scan.yml` scans it weekly.
Builds in the deploy and in CI reuse the unchanged layers of the last image the deploy pushed
(`scripts/src/image-build.ts`), so a dependency layer keeps its digest and is not uploaded again.

## Runbooks

[GitHub setup](../../runbooks/github-setup.md) · [Make the repository public](../../runbooks/make-public.md) · [Runpod setup](../../runbooks/runpod-setup.md)
