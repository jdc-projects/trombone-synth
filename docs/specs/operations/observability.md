# Observability

Uses the homelab's Grafana, Prometheus, Tempo, Loki and Sentry. Everything is declared in OpenTofu.

| Signal  | Source                              | Mechanism                                                          |
| ------- | ----------------------------------- | ------------------------------------------------------------------ |
| Metrics | api                                 | `/metrics` scraped by a `ServiceMonitor`                           |
| Metrics | database                            | CloudNativePG's exporter, scraped by its `PodMonitor`              |
| Traces  | web, api, pool job                  | OpenTelemetry in code, to the cluster collector (Tempo) and Sentry |
| Traces  | browser, worker                     | Sentry's SDKs, to Sentry, on the same traces                       |
| Logs    | web, api                            | Structured JSON on stdout, collected by Loki                       |
| Errors  | browser, web, api, pool job, worker | Self-hosted Sentry, one project, tagged by `component`             |

Everything at runtime reports to one Sentry project, `trombone-synth`: the browser, the web server,
the API, the listening pool job and the worker, each event tagged with its `component` (`browser`,
`web`, `api`, `listening-pool`, `worker`) and carrying the environment. Each also reports its release,
the commit, with two exceptions. The pool job reports none, as its pod cannot change with each
commit. The worker reports its image, as `worker@` and the first 12 characters of its digest: any
change to its settings replaces every worker, so they cannot change with each commit. Training is not runtime and does not report
to it. Sentry receives no request content. The web server, API and pool job trace with one
OpenTelemetry SDK each (`packages/observability`), set up in code: its spans go to the homelab's
collector, which passes them to Tempo, and to the project's OTLP endpoint, and Sentry attaches each
error to the span active when it happened, so an error opens on its trace. One trace runs from the
browser to the worker: the browser traces page loads and navigations and sends the W3C `traceparent`
with its calls to `/api/` and nowhere else, each render request starting a trace of its own; the API
continues it, passes on the trace alone (no baggage), and hands it to each Runpod job, whose
`render` span joins it. Every request and render is traced, but for Kubernetes probes (the web
server's on `/health`, a path of their own) and metrics scrapes; the listening pool's build is one
trace, each of its renders one of its own linked to it, and a failed build's error is on the
build's; request spans are named by route. Valkey commands are not traced: no instrumentation covers
its client. A 503 the app expects is not reported: the listening test before its pool is built, or
voting during an outage already alerted on, the database's nightly backup included. A 503 from the
clip store failing is reported once per failure, with it as the cause, so the event says what went
wrong; so is a vote lost because its pair could not be put back. The browser gets its DSN from the
page, so one image works anywhere.

## Key metrics

HTTP rate, errors and latency; renders by voice and outcome; queue delay, cold starts and
inference time; cache hits; notes moved; endpoint workers and jobs.

Render metrics: `renders_total` by voice and outcome (started, cached, completed, failed),
`renders_refused_total` by limit (or `unavailable`, while Valkey is down), `render_index_failures_total`
(renders kept but not recorded in Postgres), `render_cold_starts_total`, `render_queue_seconds` and
`render_inference_seconds` (Runpod's own delay and execution times), `notes_moved_total`, and
`runpod_endpoint_workers` and `runpod_endpoint_jobs` by state, from the endpoint's health; every API replica reports these, so queries take the `max` of them, not the sum.

Database metrics: `database_up` from the API (1 while it reaches the database; absent without one),
and CloudNativePG's own, such as `cnpg_pg_replication_in_recovery` (0 on the primary),
`cnpg_backends_total` and `cnpg_pg_database_size_bytes`.

The Runpod balance and training pods are watched by the reaper workflow with the training key,
not the api: every 15 minutes it terminates overdue pods, writes the balance to its summary, and
fails below the [budget thresholds](budget.md#thresholds), which GitHub reports.

## Dashboard and alerts

One Grafana dashboard (`GrafanaDashboard` resource) covering service health, rendering, spend and the database.
Alerts are `PrometheusRule` resources:

| Alert                      | Condition                               |
| -------------------------- | --------------------------------------- |
| API down / high error rate | No scrape, or sustained 5xx             |
| Renders failing            | Failure ratio over threshold            |
| Workers not scaling down   | Workers present long after the last job |
| Database down              | No primary for 5 minutes                |
| API cannot reach database  | `database_up` 0 for 10 minutes          |

The homelab's nightly backup hibernates the database and, while it does, silences every alert in
the namespace, the app's included: one that starts then, such as workers not scaling down, fires
once the backup is over, about an hour or two later.

Every feature adds its own metrics and alerts as part of the same change.

Balance and overrunning training pods are reported by the reaper workflow failing, above.
