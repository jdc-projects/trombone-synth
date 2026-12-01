# Observability

Uses the homelab's Grafana, Prometheus, Tempo, Loki and Sentry. Everything is declared in OpenTofu.

| Signal  | Source                     | Mechanism                                                            |
| ------- | -------------------------- | -------------------------------------------------------------------- |
| Metrics | api                        | `/metrics` scraped by a `ServiceMonitor`                             |
| Traces  | web, api                   | OpenTelemetry operator auto-instrumentation to the cluster collector |
| Logs    | web, api                   | Structured JSON on stdout, collected by Loki                         |
| Errors  | web, api, worker, training | Self-hosted Sentry, one project per component                        |

Sentry receives errors only, without request content; tracing is OpenTelemetry's. The browser
gets its DSN from the page, so one image works anywhere.

## Key metrics

HTTP rate, errors and latency; renders by voice and outcome; queue delay, cold starts and
inference time; cache hits; notes moved; endpoint workers and jobs.

Render metrics: `renders_total` by voice and outcome (started, cached, completed, failed),
`renders_refused_total` by limit (or `unavailable`, while Valkey is down), `render_cold_starts_total`, `render_queue_seconds` and
`render_inference_seconds` (Runpod's own delay and execution times), `notes_moved_total`, and
`runpod_endpoint_workers` and `runpod_endpoint_jobs` by state, from the endpoint's health; every API replica reports these, so queries take the `max` of them, not the sum.

The Runpod balance and training pods are watched by the reaper workflow with the training key,
not the api: every 15 minutes it terminates overdue pods, writes the balance to its summary, and
fails below the [budget thresholds](budget.md#thresholds), which GitHub reports.

## Dashboard and alerts

One Grafana dashboard (`GrafanaDashboard` resource) covering service health, rendering and spend.
Alerts are `PrometheusRule` resources:

| Alert                      | Condition                               |
| -------------------------- | --------------------------------------- |
| API down / high error rate | No scrape, or sustained 5xx             |
| Renders failing            | Failure ratio over threshold            |
| Workers not scaling down   | Workers present long after the last job |

Every feature adds its own metrics and alerts as part of the same change.

Balance and overrunning training pods are reported by the reaper workflow failing, above.
