# Local environment

| Mode  | Command                      | Behaviour                  |
| ----- | ---------------------------- | -------------------------- |
| Dev   | `npm run dev`                | Live reload                |
| Start | `npm run build && npm start` | Built artefacts, prod-like |

Both run Traefik, Valkey and RustFS in Docker (or Podman) from `infra/compose.yaml`; Traefik
serves the routes from `infra/routing` at `http://localhost:8080`. All browser, API and live-test
traffic goes through the proxy. There is no authentication locally. Renders kept locally last
between runs, in the `renders` volume.

The compose file pins Valkey and RustFS by digest for every environment: the API's integration
tests start their own copies of both, and OpenTofu deploys the same images.

The inference worker runs locally through the Runpod SDK's local server with small fixture models,
so nothing local or in CI spends money.

Node is pinned by `.nvmrc`; Python by `apps/model` with `uv`.
