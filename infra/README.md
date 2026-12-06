# Infrastructure

| Path                        | Purpose                                                      |
| --------------------------- | ------------------------------------------------------------ |
| `routing/routes.json`       | Path routes, used by the local proxy and the cluster ingress |
| `traefik/`, `compose*.yaml` | Local edge only                                              |
| `iac/`                      | OpenTofu root module                                         |

Design: [deployment](../docs/specs/architecture/deployment.md). `npm run lint:tofu` checks `iac/`
without cluster access. The deploy applies `iac/` on every push to `trunk`, whose
pull request passed CI ([checks](../docs/runbooks/deployment.md)).
