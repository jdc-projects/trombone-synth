locals {
  # A self-hosted Sentry has a single organisation with this slug.
  sentry_organization = "sentry"
}

resource "sentry_team" "app" {
  organization = local.sentry_organization
  name         = local.name
  slug         = local.name
}

# One project for everything at runtime, so one place to triage and one DSN to configure:
# docs/specs/operations/observability.md.
resource "sentry_project" "runtime" {
  organization = local.sentry_organization
  teams        = [sentry_team.app.slug]
  name         = local.name
  slug         = local.name
  platform     = "node"
}

data "sentry_key" "runtime" {
  organization = local.sentry_organization
  project      = sentry_project.runtime.slug
  first        = true
}

locals {
  # What every runtime component reports and traces with: Sentry, and the homelab's collector,
  # which passes spans on to Tempo.
  reporting_env = {
    OTEL_EXPORTER_OTLP_ENDPOINT = "http://otel-collector.otel.svc:4318"
    SENTRY_DSN                  = data.sentry_key.runtime.dsn["public"]
    SENTRY_ENVIRONMENT          = "production"
    APP_VERSION                 = var.release
  }
}

# Not destroyed, so the issues they hold are not lost with them.
removed {
  from = sentry_project.app

  lifecycle {
    destroy = false
  }
}

removed {
  from = sentry_project.worker

  lifecycle {
    destroy = false
  }
}
