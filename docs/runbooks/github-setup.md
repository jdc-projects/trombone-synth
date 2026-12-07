# GitHub setup

## Context

Repository configuration that cannot come from code. Needed before the first deployment and the
first training run. Secret purposes and scopes are listed in
[access and security](../specs/operations/access-and-security.md).

## Execution

1. Confirm the organisation's `self-hosted` runners accept this repository
   (Organisation → Settings → Actions → Runner groups).
2. Add the cluster values the homelab repository uses. The certificate values are the base64
   strings from an administrator kubeconfig:

   | Kind     | Name                                                                                           |
   | -------- | ---------------------------------------------------------------------------------------------- |
   | Secret   | `KUBE_CLIENT_CERT_DATA`, `KUBE_CLIENT_KEY_DATA`, `KUBE_CLUSTER_CA_CERT_DATA`, `K3S_IP_ADDRESS` |
   | Variable | `SERVER_BASE_DOMAIN`, `SERVER_KUBE_PORT`                                                       |

   ```bash
   kubectl config view --raw --minify -o 'jsonpath={.users[0].user.client-certificate-data}' |
     gh secret set KUBE_CLIENT_CERT_DATA   # likewise client-key-data and certificate-authority-data
   gh secret set K3S_IP_ADDRESS            # prompts for the value
   gh variable set SERVER_BASE_DOMAIN --body <domain>
   ```

3. Add the application secrets:

   | Secret                                                                       | Value                                                                           |
   | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
   | `RUNPOD_DEPLOY_API_KEY`, `RUNPOD_RUNTIME_API_KEY`, `RUNPOD_TRAINING_API_KEY` | From [Runpod setup](runpod-setup.md)                                            |
   | `RELEASE_GITHUB_TOKEN`                                                       | Fine-grained token with an expiry, this repository only: Contents read/write    |
   | `LOCKFILE_GITHUB_TOKEN`                                                      | Fine-grained token, this repository only: Contents and Pull requests read/write |
   | `PACKAGES_PULL_TOKEN`                                                        | **Classic** token with only `read:packages`; Packages accepts no other kind     |
   | `BASIC_AUTH_USERNAME`, `BASIC_AUTH_PASSWORD`                                 | Chosen by you; share privately with reviewers                                   |

   The pull token expires: the cluster cannot pull new images until it is replaced. The first
   deployment needs only the cluster values, the basic auth pair and the pull token.

4. Turn on Dependabot (Settings → Code security): the dependency graph, Dependabot alerts and
   Dependabot security updates. Grouping security updates comes from `.github/dependabot.yml`.

   ```bash
   gh api -X PUT repos/jdc-projects/trombone-synth/vulnerability-alerts
   gh api -X PUT repos/jdc-projects/trombone-synth/automated-security-fixes
   for label in dependencies javascript python github-actions docker opentofu; do
     gh label create "$label" --force
   done
   ```

   CI needs no secrets, so Dependabot needs none of its own.

## Validation

`gh secret list` and `gh variable list` show every name above.
`gh api repos/jdc-projects/trombone-synth/automated-security-fixes` shows `"enabled":true`, and
Insights → Dependency graph → Dependabot lists every ecosystem in `.github/dependabot.yml` without
errors.
