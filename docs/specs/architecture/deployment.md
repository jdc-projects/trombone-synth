# Deployment

On every commit to `trunk` a GitHub Actions workflow applies one OpenTofu root
module (`infra/iac`), using `self-hosted` runners. State uses the Kubernetes backend in the
cluster's `tf-state` namespace. Images are built in one job and applied in another, which waits
for the state lock and has time for every rollout to finish or fail.
CI does not run again on `trunk`: what merges has passed CI on its pull request, up to date with
`trunk` ([continuous integration](../development/workflow.md#continuous-integration)).

```mermaid
flowchart LR
  lock[models.lock.json] --> fetch[Download model releases]
  fetch --> images[Build, scan and push images<br/>web · api · worker]
  images --> tofu[tofu apply]
  tofu --> db[Homelab: Postgres,<br/>then the migration job]
  tofu --> rp[Runpod: endpoint]
  db -. migrations applied .-> k8s[Homelab: web, api, Valkey, RustFS,<br/>ingress, monitoring, Sentry]
  rp -. new endpoint checked .-> k8s
  k8s --> pool[Homelab: the listening pool job]
  tofu --> smoke[Smoke test through the edge]
```

| Target                                  | How                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Homelab workloads                       | `hashicorp/kubernetes` provider                                                                                                                  |
| Postgres                                | A CloudNativePG `Cluster`, as the homelab's other apps run theirs                                                                                |
| Ingress                                 | The homelab `ingress` module, pinned to a commit SHA                                                                                             |
| Runpod endpoint and registry credential | Official `runpod/runpod` provider                                                                                                                |
| Sentry project                          | `jianyuan/sentry` provider                                                                                                                       |
| Grafana and Prometheus                  | Operator custom resources                                                                                                                        |
| Images                                  | `ghcr.io`; started and scanned before push, deployed by digest; rebuilt only when their inputs change, reusing the last image's unchanged layers |

- The app is served at `trombone-synth.<base domain>`: `/` to web, `/api` to the API. The routes
  come from `infra/routing`, shared with the local proxy.
- [Basic auth](../operations/access-and-security.md) is part of the very first deployment.
- The web app has a card on the homelab's Homepage dashboard; the API has none.
- Model manifests from the locked releases are given to the API as configuration; weights are
  baked into the worker image. Changing a model therefore means changing the lockfile.
- A missing model release in the lockfile disables that model's voices rather than failing.
- A new worker image gets a new Runpod endpoint. The web app and API are updated only once it has
  rendered with every deployed model, so they never offer one the workers cannot render
  ([inference](inference.md#deploying-a-new-image)), and once the new API image's migrations are
  applied ([database](database.md#schema-and-migrations)).
- A deploy that changes the database cluster, such as a new Postgres image, waits for both
  instances to be ready. During the homelab's nightly backup one is fenced, so the deploy fails
  once the wait times out: run it again when the backup is over. Other deploys are unaffected.
- Once the app is updated, a job builds the [listening test](listening-test.md#building-it)'s pool
  for the new models. The deploy does not wait for it.
