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
inference time; cache hits; notes moved; Runpod balance; endpoint workers and jobs; project pods
running and past their deadline.

The api reads the Runpod figures with its runtime key, at most once a minute
(`runpod_balance_usd`, `runpod_training_pods`, `runpod_training_pods_overdue`); a figure Runpod
refuses is absent rather than zero, and an absent balance raises its own alert.

## Dashboard and alerts

One Grafana dashboard (`GrafanaDashboard` resource) covering service health, rendering and spend.
Alerts are `PrometheusRule` resources:

| Alert                      | Condition                                 |
| -------------------------- | ----------------------------------------- |
| API down / high error rate | No scrape, or sustained 5xx               |
| Renders failing            | Failure ratio over threshold              |
| Balance low                | [Budget thresholds](budget.md#thresholds) |
| Balance unknown            | No balance reading for 30 minutes         |
| Workers not scaling down   | Workers present long after the last job   |
| Training pod overrunning   | Project pod present past its deadline     |

Every feature adds its own metrics and alerts as part of the same change.
