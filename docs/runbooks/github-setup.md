# GitHub setup

## Context

Repository configuration that cannot come from code. Needed before the first deployment and the
first training run. Secret purposes and scopes are listed in
[access and security](../specs/operations/access-and-security.md).

## Execution

1. Confirm the organisation's `self-hosted` runners accept this repository
   (Organisation → Settings → Actions → Runner groups).
2. Add the cluster values the homelab repository already uses:

   | Kind     | Name                                                                                           |
   | -------- | ---------------------------------------------------------------------------------------------- |
   | Secret   | `KUBE_CLIENT_CERT_DATA`, `KUBE_CLIENT_KEY_DATA`, `KUBE_CLUSTER_CA_CERT_DATA`, `K3S_IP_ADDRESS` |
   | Variable | `SERVER_BASE_DOMAIN`, `SERVER_KUBE_PORT`                                                       |

   ```bash
   gh secret set KUBE_CLIENT_CERT_DATA   # prompts for the value
   gh variable set SERVER_BASE_DOMAIN --body <domain>
   ```

3. Add the application secrets:

   | Secret                                                                       | Value                                                                           |
   | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
   | `RUNPOD_DEPLOY_API_KEY`, `RUNPOD_RUNTIME_API_KEY`, `RUNPOD_TRAINING_API_KEY` | From [Runpod setup](runpod-setup.md)                                            |
   | `RELEASE_GITHUB_TOKEN`                                                       | Fine-grained token with an expiry, this repository only: Contents read/write    |
   | `LOCKFILE_GITHUB_TOKEN`                                                      | Fine-grained token, this repository only: Contents and Pull requests read/write |
   | `PACKAGES_PULL_TOKEN`                                                        | Classic token with `read:packages` only                                         |
   | `BASIC_AUTH_USERNAME`, `BASIC_AUTH_PASSWORD`                                 | Chosen by you; share privately with reviewers                                   |

## Validation

`gh secret list` and `gh variable list` show every name above.
