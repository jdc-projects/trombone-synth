# Local environment

| Mode  | Command                      | Behaviour                  |
| ----- | ---------------------------- | -------------------------- |
| Dev   | `npm run dev`                | Live reload                |
| Start | `npm run build && npm start` | Built artefacts, prod-like |

Both run Traefik in Docker (or Podman) with the routes from `infra/routing`, at
`http://localhost:8080`. All browser, API and live-test traffic goes through the proxy. There is no
authentication locally.

The inference worker runs locally through the Runpod SDK's local server with small fixture models,
so nothing local or in CI spends money.

Node is pinned by `.nvmrc`; Python by `apps/model` with `uv`.
