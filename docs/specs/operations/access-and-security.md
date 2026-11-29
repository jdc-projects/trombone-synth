# Access and security

## Access

- The deployed app and API are protected by HTTP Basic auth from the homelab `ingress` module, one
  shared credential and realm, from the first deployment. Reviewers receive the credential
  privately.
- The homelab geoblock is off for this app so reviewers can be anywhere; CrowdSec stays on.
- No authentication locally.

## Secrets

| Secret                | Used by                            | Scope                                            |
| --------------------- | ---------------------------------- | ------------------------------------------------ |
| Runpod deploy key     | Deploy workflow                    | Manage endpoint and registry credential          |
| Runpod runtime key    | api                                | Invoke the endpoint; read billing                |
| Runpod training key   | Training launcher and reaper       | Manage pods; read billing                        |
| GitHub training token | Training pod and lockfile workflow | This repository only: contents and pull requests |
| Image pull token      | Cluster and Runpod                 | Read packages                                    |
| Cluster credentials   | Deploy workflow                    | As used by the homelab                           |
| Basic auth credential | Ingress                            | Reviewers                                        |

Secrets live in GitHub Actions secrets and Kubernetes Secrets, never in the repository. Give each
the narrowest scope the provider allows.

## Repository

The repository is private during development and public for submission. Self-hosted runners are
privileged and inside the home network, so before it becomes public: require approval for every
outside contributor's workflow run, protect `trunk`, and audit history for anything private.

## Supply chain

Actions are pinned to commit SHAs with least-privilege permissions; tool images and binaries are
pinned and verified. Gates: Opengrep, Checkov, Trivy, zizmor, Gitleaks.

## Runbooks

[GitHub setup](../../runbooks/github-setup.md) · [Runpod setup](../../runbooks/runpod-setup.md)
