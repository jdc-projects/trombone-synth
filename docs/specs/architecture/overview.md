# System architecture

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS + basic auth| edge[Traefik edge]
  subgraph homelab [Homelab Kubernetes]
    edge -->|/| web[web<br/>Next.js]
    edge -->|/api| api[api<br/>NestJS + Fastify]
    api --> valkey[(Valkey<br/>jobs, limits)]
    api --> rustfs[(RustFS<br/>renders)]
    api --> postgres[(Postgres<br/>vote totals)]
  end
  api -->|run / status| endpoint
  subgraph runpod [Runpod]
    endpoint[Serverless endpoint<br/>scale to zero]
    pod[Training pod<br/>short-lived]
  end
  pod -->|publish model| release[(GitHub Release)]
  release -->|baked in at deploy| endpoint
```

Training is in [training](training.md); the request path is in [inference](inference.md); what
Postgres keeps is in [database](database.md).

## Components

| Path                                          | Language                      | Responsibility                                                          |
| --------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| `apps/web`                                    | TypeScript, Next.js           | UI and browser-rendered sources ([web](web.md))                         |
| `apps/api`                                    | TypeScript, NestJS on Fastify | Library, MIDI handling, render jobs, endpoint client ([API](api.md))    |
| `apps/model`                                  | Python, PyTorch               | Synthesiser, training, evaluation, inference worker ([model](model.md)) |
| `packages/performance`                        | TypeScript                    | [MIDI to pitch and loudness curves](performance-conversion.md)          |
| `packages/contracts`                          | TypeScript (Zod)              | API and inference contracts, generated schemas                          |
| `packages/eslint-config`, `packages/tsconfig` | config                        | Shared tooling settings                                                 |
| `scripts`                                     | TypeScript                    | Developer and operational utilities                                     |
| `tests`                                       | TypeScript                    | Cross-app Playwright and Artillery suites                               |
| `bruno`                                       | Bruno                         | Manual API requests                                                     |
| `infra/routing`                               | JSON                          | Path routes, shared by local proxy and cluster                          |
| `infra/traefik`, `infra/iac`                  | config, OpenTofu              | Local edge; deployment                                                  |
| `recordings`                                  | FLAC                          | Training and test audio                                                 |

## Principles

- Python is used only for the model: training, evaluation and the inference worker. Everything
  else, including the MIDI-to-curves logic, is TypeScript.
- The inference worker is deliberately thin: curves in, audio out.
- Every interface is versioned: `/api/v1`, a `version` field in worker requests, schema versions
  in model artefacts.
- Contracts are defined once, in Zod; OpenAPI, JSON Schema and client types are generated from it
  and committed, with a test that fails when they drift.
- Turborepo orchestrates builds and checks with caching; npm workspaces manage packages.
