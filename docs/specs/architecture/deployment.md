# Deployment

A GitHub Actions workflow on every commit to `trunk` applies one OpenTofu root module
(`infra/iac`), using `self-hosted` runners. State uses the Kubernetes backend in the cluster's
`tf-state` namespace.

```mermaid
flowchart LR
  lock[models.lock.json] --> fetch[Download model releases]
  fetch --> images[Build, scan and push images<br/>web · api · worker]
  images --> tofu[tofu apply]
  tofu --> k8s[Homelab: web, api, ingress,<br/>monitoring, Sentry]
  tofu --> rp[Runpod: template and endpoint]
  tofu --> smoke[Smoke test through the edge]
```

| Target                                  | How                                                  |
| --------------------------------------- | ---------------------------------------------------- |
| Homelab workloads                       | `hashicorp/kubernetes` provider                      |
| Ingress                                 | The homelab `ingress` module, pinned to a commit SHA |
| Runpod endpoint and registry credential | Official `runpod/runpod` provider                    |
| Sentry projects                         | `jianyuan/sentry` provider                           |
| Grafana and Prometheus                  | Operator custom resources                            |
| Images                                  | `ghcr.io`, scanned with Trivy before deploy          |

- The app is served at `trombone-synth.<base domain>`: `/` to web, `/api` to the API. The routes
  come from `infra/routing`, shared with the local proxy.
- [Basic auth](../operations/access-and-security.md) is part of the very first deployment.
- Model manifests from the locked releases are given to the API as configuration; weights are
  baked into the worker image. Changing a model therefore means changing the lockfile.
- A missing model release in the lockfile disables that model's voices rather than failing.
