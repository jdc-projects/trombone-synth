# Local environment

| Mode  | Command                      | Behaviour                  |
| ----- | ---------------------------- | -------------------------- |
| Dev   | `npm run dev`                | Live reload                |
| Start | `npm run build && npm start` | Built artefacts, prod-like |

Both run Traefik, Valkey, RustFS and Postgres in Docker (or Podman) from `infra/compose.yaml`, and
apply the [database](database.md)'s migrations before the apps start; Traefik serves the routes
from `infra/routing` at `http://localhost:8080`. All browser, API and live-test traffic goes
through the proxy. There is no authentication locally. Renders and votes kept locally last between
runs, in the `renders` and `votes` volumes. Once the API is up, the stack builds the
[listening test](listening-test.md#building-it)'s pool, as the deploy's job does.

The compose file pins Valkey, RustFS and Postgres by digest for every environment: the API's
integration tests start their own copies of all three, and OpenTofu deploys the same Valkey and
RustFS images. Valkey's is the Debian build, which the homelab's Valkey chart runs. The cluster's
Postgres is CloudNativePG's build of the same version, as the official image cannot run under its
operator.

The inference worker runs locally through the Runpod SDK's local server with small fixture models,
so nothing local or in CI spends money.

Node is pinned by `.nvmrc`; Python by `apps/model` with `uv`.
